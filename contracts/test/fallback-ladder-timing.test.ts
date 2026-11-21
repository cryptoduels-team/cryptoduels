/**
 * Pinned arithmetic of the fallback resolution ladder (ADR-0037 errata, security-audit run-2).
 *
 * ADR-0037 claimed the ladder needs 550 blocks and is therefore unreachable
 * before the 450-block expiration. That arithmetic was wrong: it counted
 * FALLBACK_REVEAL_WINDOW (a re-announce guard) as an execution delay. The real
 * ladder settles at announce(300) + distance(50) + 1 = 351 blocks — BEFORE the
 * default `duelExpirationBlocks = 450`. This file pins the real constants and
 * the settle block so the ADR's claim can never silently drift again, and pins
 * the second-order property the corrected decision relies on: no post-seed
 * player action exists for chance duels, so a pre-readable seed yields no
 * exploitable edge.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PublicClient, TestClient } from 'viem';
import { DUEL_FIELD, DuelStatus } from './helpers/constants.js';
import { withActiveDuelFixture } from './helpers/fixtures.js';

/** Every SUCCESSFUL write mines its own block (a reverted write executes at the
 *  next block without mining it — mine one block after each expected revert).
 *  Advance to `createdBlock + offset` so the NEXT call executes exactly there. */
async function landAt(
  { publicClient, testClient }: { publicClient: PublicClient; testClient: TestClient },
  createdBlock: bigint,
  offset: bigint,
): Promise<void> {
  const current = await publicClient.getBlockNumber();
  await testClient.mine({ blocks: Number(createdBlock + offset - BigInt(current)) });
}

describe('Fallback ladder timing (ADR-0037 errata)', () => {
  it('pins the real arithmetic: announce at createdBlock+300, reveal +50, window 200, expiry 450', async () => {
    const { vault } = await withActiveDuelFixture();
    assert.equal(await vault.read.FALLBACK_MIN_AGE(), 300n, 'FALLBACK_MIN_AGE');
    assert.equal(await vault.read.FALLBACK_REVEAL_DISTANCE(), 50n, 'FALLBACK_REVEAL_DISTANCE');
    assert.equal(await vault.read.FALLBACK_REVEAL_WINDOW(), 200n, 'FALLBACK_REVEAL_WINDOW');
    assert.equal(await vault.read.duelExpirationBlocks(), 450n, 'default duelExpirationBlocks');
    // The settle block is announce(300) + distance(50) + 1 = 351 — inside the
    // 450-block window. The re-announce window (200) adds nothing to it.
    assert.ok(300n + 50n + 1n < 450n, 'the ladder settles before the default expiration deadline');
  });

  it('operator announceFallback: reverts at B+299, succeeds exactly at B+300 (revealAt = B+350)', async () => {
    const { vault, operator, publicClient, testClient } = await withActiveDuelFixture();
    const createdBlock = (await vault.read.duels([1n]))[DUEL_FIELD.createdBlock];

    await landAt({ publicClient, testClient }, createdBlock, 298n); // next call executes at B+299
    await assert.rejects(
      vault.write.announceFallback([1n], { account: operator.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('FallbackTooEarly'),
          `Expected FallbackTooEarly, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
    // a reverted write does not mine its block — advance so the next write executes at B+300
    await testClient.mine({ blocks: 1 });

    const hash = await vault.write.announceFallback([1n], { account: operator.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(
      BigInt(receipt.blockNumber),
      createdBlock + 300n,
      'operator may announce exactly at createdBlock + FALLBACK_MIN_AGE',
    );
    assert.equal(
      await vault.read.fallbackRevealAt([1n]),
      createdBlock + 350n,
      'revealAt = announce block + FALLBACK_REVEAL_DISTANCE (B+300 + 50)',
    );
  });

  it('permissionless announceFallback boundary: outsider reverts at B+599, succeeds at B+600', async () => {
    const { vault, outsider, publicClient, testClient } = await withActiveDuelFixture();
    const createdBlock = (await vault.read.duels([1n]))[DUEL_FIELD.createdBlock];

    await landAt({ publicClient, testClient }, createdBlock, 598n); // next call executes at B+599
    await assert.rejects(
      vault.write.announceFallback([1n], { account: outsider.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('FallbackOnlyOperator'),
          `Expected FallbackOnlyOperator, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
    // a reverted write does not mine its block — advance so the next write executes at B+600
    await testClient.mine({ blocks: 1 });

    const hash = await vault.write.announceFallback([1n], { account: outsider.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(
      BigInt(receipt.blockNumber),
      createdBlock + 600n,
      'ANYONE may announce from createdBlock + 2*FALLBACK_MIN_AGE',
    );
    assert.equal(
      await vault.read.fallbackRevealAt([1n]),
      createdBlock + 650n,
      'late announce pushes revealAt to B+600 + 50 (this is why the window stays a liveness backstop, not a settle delay)',
    );
  });

  it('executeFallback reverts at B+350 and settles at B+351 — 99 blocks before the B+450 deadline', async () => {
    const { vault, operator, publicClient, testClient } = await withActiveDuelFixture();
    const createdBlock = (await vault.read.duels([1n]))[DUEL_FIELD.createdBlock];

    await landAt({ publicClient, testClient }, createdBlock, 299n); // announce executes at B+300
    await vault.write.announceFallback([1n], { account: operator.account });

    await landAt({ publicClient, testClient }, createdBlock, 349n); // next call executes at B+350
    await assert.rejects(
      vault.write.executeFallback([1n], { account: operator.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('FallbackRevealNotReady'),
          `Expected FallbackRevealNotReady, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
    // a reverted write does not mine its block — advance so the next write executes at B+351
    await testClient.mine({ blocks: 1 });

    const hash = await vault.write.executeFallback([1n], { account: operator.account });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    assert.equal(
      BigInt(receipt.blockNumber),
      createdBlock + 351n,
      'the ladder settles at announce(300) + distance(50) + 1',
    );
    assert.equal(
      (await vault.read.duels([1n]))[DUEL_FIELD.status],
      DuelStatus.RESOLVED,
      'the duel is RESOLVED by the fallback seed',
    );
    const deadline = createdBlock + (await vault.read.duelExpirationBlocks());
    assert.equal(
      deadline - BigInt(receipt.blockNumber),
      99n,
      'the ladder settled BEFORE the default 450-block expiration closes',
    );
  });

  it('no post-seed player action: cancelDuel reverts PlayerCancelUnavailable for a chance duel even after announcement', async () => {
    const { vault, operator, player1, publicClient, testClient } = await withActiveDuelFixture();
    const createdBlock = (await vault.read.duels([1n]))[DUEL_FIELD.createdBlock];

    // Past CANCEL_DELAY (B+300) so the timing gate would pass if it were reached.
    await landAt({ publicClient, testClient }, createdBlock, 301n);
    // Operator announces the fallback (executes at B+302): the seed is not yet
    // readable, but the announcement is a pre-seed on-chain fact.
    await vault.write.announceFallback([1n], { account: operator.account });

    // Chance duels have no player cancel path at any point after creation —
    // this is the property that makes a pre-readable seed unexploitable.
    await assert.rejects(
      vault.write.cancelDuel([1n], { account: player1.account }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('PlayerCancelUnavailable'),
          `Expected PlayerCancelUnavailable, got: ${(err as Error).message}`,
        );
        return true;
      },
    );
    assert.equal(
      (await vault.read.duels([1n]))[DUEL_FIELD.status],
      DuelStatus.ACTIVE,
      'the duel stays ACTIVE — the player has no action that reacts to the announcement',
    );
  });
});
