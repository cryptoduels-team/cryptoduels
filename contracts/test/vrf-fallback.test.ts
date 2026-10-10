import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD as D, DuelStatus, TIER_1 } from './helpers/constants.js';
import { withActiveDuelFixture } from './helpers/fixtures.js';

/**
 * VRF Fallback Resolution (PR 2) — a matched instant duel ALWAYS resolves.
 *
 * FB.x contract:
 *   - `resolveFallback(duelId)` resolves an ACTIVE instant duel with on-chain
 *     randomness after FALLBACK_MIN_AGE blocks: operator any time after the
 *     deadline, anyone after 2x. Emits `DuelResolvedByFallback` alongside the
 *     existing `DuelResolved` (source transparency; DuelResolved ABI unchanged).
 *   - Player `cancelDuel` is no longer available for instant games (settles,
 *     never voids); skill-game participant cancel is untouched.
 *   - A late REAL VRF callback after a fallback resolution is a no-op.
 */

type VaultEvent = { eventName: string; args: Record<string, unknown> };

async function decodeVaultEvents(
  publicClient: {
    waitForTransactionReceipt: (a: {
      hash: `0x${string}`;
    }) => Promise<{ logs: readonly { data: `0x${string}`; topics: readonly `0x${string}`[] }[] }>;
  },
  hash: `0x${string}`,
  names: readonly string[],
): Promise<VaultEvent[]> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return receipt.logs
    .map((log) => {
      try {
        return decodeEventLog({
          abi: Artifact_CryptoDuelsVault.abi,
          data: log.data,
          topics: log.topics as [signature: `0x${string}`, ...args: `0x${string}`[]],
        });
      } catch {
        return null;
      }
    })
    .filter((e): e is NonNullable<typeof e> => e !== null && names.includes(e.eventName ?? ''));
}

describe('VRF fallback resolution', () => {
  it('FB.1 — operator resolves after deadline: RESOLVED, source event emitted, escrow settled', async () => {
    const { vault, operator, player1, player2, testClient, publicClient } =
      await withActiveDuelFixture();

    // Past the fallback deadline (FALLBACK_MIN_AGE = 300 blocks).
    await testClient.mine({ blocks: 301 });

    const p1Before = await vault.read.balances([player1.account.address]);
    const p2Before = await vault.read.balances([player2.account.address]);
    const escrowBefore = await vault.read.totalEscrow();
    assert.equal(escrowBefore, TIER_1.amount * 2n);

    const hash = await vault.write.resolveFallback([1n], { account: operator.account });

    assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
    assert.equal(await vault.read.inDuel([player1.account.address]), false);
    assert.equal(await vault.read.inDuel([player2.account.address]), false);
    assert.equal(escrowBefore - (await vault.read.totalEscrow()), TIER_1.amount * 2n);

    // Exactly one player got the pot minus fee.
    const p1Delta = (await vault.read.balances([player1.account.address])) - p1Before;
    const p2Delta = (await vault.read.balances([player2.account.address])) - p2Before;
    const expectedPrize =
      TIER_1.amount * 2n - (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
    assert.equal(p1Delta + p2Delta, expectedPrize);
    assert.ok(p1Delta === expectedPrize || p2Delta === expectedPrize, 'winner got the prize');

    const events = await decodeVaultEvents(publicClient, hash, [
      'DuelResolved',
      'DuelResolvedByFallback',
    ]);
    assert.ok(
      events.some((e) => e.eventName === 'DuelResolved'),
      'DuelResolved must still be emitted',
    );
    const fallback = events.find((e) => e.eventName === 'DuelResolvedByFallback');
    assert.ok(fallback, 'DuelResolvedByFallback must be emitted');
    assert.equal(fallback.args.duelId, 1n);
    assert.ok((fallback.args.seed as bigint) > 0n, 'fallback seed is a real number');
  });

  it('FB.2 — operator before FALLBACK_MIN_AGE → FallbackTooEarly', async () => {
    const { vault, operator } = await withActiveDuelFixture();

    await assert.rejects(
      vault.write.resolveFallback([1n], { account: operator.account }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        assert.ok(
          message.includes('FallbackTooEarly'),
          `Expected FallbackTooEarly, got: ${message}`,
        );
        return true;
      },
    );
  });

  it('FB.3 — non-operator between 1x and 2x deadline → FallbackOnlyOperator', async () => {
    const { vault, outsider, testClient } = await withActiveDuelFixture();

    await testClient.mine({ blocks: 301 });
    await assert.rejects(
      vault.write.resolveFallback([1n], { account: outsider.account }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        assert.ok(
          message.includes('FallbackOnlyOperator'),
          `Expected FallbackOnlyOperator, got: ${message}`,
        );
        return true;
      },
    );
  });

  it('FB.4 — anyone can resolve at 2x the deadline (liveness without the operator)', async () => {
    const { vault, outsider, testClient, publicClient } = await withActiveDuelFixture();

    await testClient.mine({ blocks: 601 }); // >= 2x FALLBACK_MIN_AGE
    const hash = await vault.write.resolveFallback([1n], { account: outsider.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(receipt.status, 'success');
    assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
  });

  it('FB.5 — a participant can NO LONGER cancel an instant duel (settles, never voids)', async () => {
    const { vault, player1, testClient } = await withActiveDuelFixture();

    await testClient.mine({ blocks: 301 }); // past the old CANCEL_DELAY
    await assert.rejects(
      vault.write.cancelDuel([1n], { account: player1.account }),
      (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        assert.ok(
          message.includes('PlayerCancelUnavailable'),
          `Expected PlayerCancelUnavailable, got: ${message}`,
        );
        return true;
      },
    );
    assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.ACTIVE);
  });

  it('FB.7 — late REAL VRF callback after fallback resolution → no-op, balances intact', async () => {
    const { vault, vrfCoordinator, operator, player1, player2, testClient } =
      await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const reqHash = duel[D.vrfRequestHash];

    await testClient.mine({ blocks: 301 });
    await vault.write.resolveFallback([1n], { account: operator.account });
    assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);

    const p1 = await vault.read.balances([player1.account.address]);
    const p2 = await vault.read.balances([player2.account.address]);
    const escrow = await vault.read.totalEscrow();

    await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);

    assert.equal(await vault.read.balances([player1.account.address]), p1);
    assert.equal(await vault.read.balances([player2.account.address]), p2);
    assert.equal(await vault.read.totalEscrow(), escrow);
    assert.equal((await vault.read.duels([1n]))[D.status], DuelStatus.RESOLVED);
  });

  it('FB.8 — resolveFallback on unknown id / already-resolved reverts DuelNotActive', async () => {
    const { vault, operator, testClient } = await withActiveDuelFixture();

    await testClient.mine({ blocks: 301 });

    // Unknown duel id → zero struct is PENDING → DuelNotActive.
    await assert.rejects(
      vault.write.resolveFallback([999n], { account: operator.account }),
      /DuelNotActive/,
    );
    // Already-resolved duel → DuelNotActive.
    await vault.write.resolveFallback([1n], { account: operator.account });
    await assert.rejects(
      vault.write.resolveFallback([1n], { account: operator.account }),
      /DuelNotActive/,
    );
  });

  it('FB.9 — fallback resolution distributes fees with the exact tier math', async () => {
    const { vault, operator, feeRON, feeTreasury, feeOps, testClient } =
      await withActiveDuelFixture();

    await testClient.mine({ blocks: 301 });
    await vault.write.resolveFallback([1n], { account: operator.account });

    const expectedFee = (TIER_1.amount * 2n * BigInt(TIER_1.feeBps)) / 10_000n;
    const totalFees =
      (await vault.read.accumulatedFees([feeRON.account.address])) +
      (await vault.read.accumulatedFees([feeTreasury.account.address])) +
      (await vault.read.accumulatedFees([feeOps.account.address]));
    assert.equal(totalFees, expectedFee);
  });
});
