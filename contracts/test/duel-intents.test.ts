/**
 * Tests for ADR-0022 slice 2a: duel intents (storage + lifecycle).
 *
 * Covers: createDuelIntent (lock entry), cancelDuelIntent (owner refund),
 * expireDuelIntent (permissionless TTL refund), validation, pause behavior,
 * and per-player intent accounting.
 *
 * NOT covered: joinDuel, VRF, matchmaking (future slices).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, toHex } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { TIER_1, TIER_2 } from './helpers/constants.js';
import { deployFixture, withDepositsFixture } from './helpers/fixtures.js';

/**
 * Extract intentId from a DuelIntentCreated event in the tx receipt.
 */
function getIntentId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>) {
  const event = receipt.logs
    .map((l: any) => {
      try {
        return decodeEventLog({
          data: l.data,
          topics: l.topics,
          abi: Artifact_CryptoDuelsVault.abi,
        });
      } catch {
        return null;
      }
    })
    .filter(
      (e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelIntentCreated',
    );
  assert.ok(event.length >= 1, 'DuelIntentCreated event emitted');
  return BigInt(event[0].args.intentId);
}

describe('Duel Intents (ADR-0022 slice 2a)', () => {
  // ─── 1. create locks the entry ──────────────────────────────────────

  describe('createDuelIntent — basic lock', () => {
    it('decreases balance by exactly the entry amount and records intent', async () => {
      const { vault, player1, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const balBefore = await vault.read.balances([player1.account.address]);
      const escrowBefore = await vault.read.totalEscrow();

      const hash = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      const balAfter = await vault.read.balances([player1.account.address]);
      const escrowAfter = await vault.read.totalEscrow();

      assert.equal(balBefore - balAfter, TIER_1.amount, 'balance decreased by exactly tier amount');
      assert.equal(
        escrowAfter - escrowBefore,
        TIER_1.amount,
        'escrow increased by exactly tier amount',
      );

      const f = await vault.read.readDuelIntent([0n]);
      assert.equal(f[0].toLowerCase(), player1.account.address.toLowerCase(), 'player1 is set');
      assert.equal(f[1], TIER_1.amount, 'amount matches tier');
      assert.ok(
        f[2] >= (await publicClient.getBlock()).timestamp + 60n - 5n,
        'expiresAt ~ block.timestamp + 60',
      );
      assert.equal(Number(f[3]), 1, 'tier is 1');
      assert.equal(Number(f[4]), 5, 'gameType is 5');
      assert.equal(f[5], true, 'intent is open');

      // Verify event
      const event = receipt.logs
        .map((l: any) => {
          try {
            return decodeEventLog({
              data: l.data,
              topics: l.topics,
              abi: Artifact_CryptoDuelsVault.abi,
            });
          } catch {
            return null;
          }
        })
        .filter(
          (e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelIntentCreated',
        );
      assert.equal(event.length, 1, 'DuelIntentCreated event emitted');
      assert.equal(Number(event[0].args.intentId), 0, 'intentId is 0');
    });

    it('increments _openIntentCount for the player', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const countBefore = await vault.read.getOpenIntentCount([player1.account.address]);
      await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const countAfter = await vault.read.getOpenIntentCount([player1.account.address]);
      assert.equal(
        Number(countAfter) - Number(countBefore),
        1,
        '_openIntentCount incremented by 1',
      );
    });

    it('increments _nextIntentId monotonically', async () => {
      const { vault, player1, player2, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const id1Before = await vault.read.getNextIntentId();
      const _h1 = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const id1After = await vault.read.getNextIntentId();
      assert.equal(id1After - id1Before, 1n, '_nextIntentId incremented by 1');

      const id2Before = id1After;
      const _h2 = await vault.write.createDuelIntent([0, 1], { account: player2.account });
      const id2After = await vault.read.getNextIntentId();
      assert.equal(id2After - id2Before, 1n, '_nextIntentId incremented again');
      assert.equal(id1After, 1n, 'first intentId is 1');
      assert.equal(id2After, 2n, 'second intentId is 2');
    });
  });

  // ─── 2. create with insufficient balance ────────────────────────────

  describe('createDuelIntent — insufficient balance', () => {
    it('reverts and leaves balance untouched', async () => {
      const { vault, player1, owner } = await deployFixture();

      const balBefore = await vault.read.balances([player1.account.address]);
      assert.equal(balBefore, 0n, 'player starts with 0 balance');

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      const escrowBefore = await vault.read.totalEscrow();
      const nextIdBefore = await vault.read.getNextIntentId();

      await assert.rejects(
        vault.write.createDuelIntent([5, 1], { account: player1.account }),
        /InsufficientBalance/,
      );

      assert.equal(
        await vault.read.balances([player1.account.address]),
        balBefore,
        'balance must be untouched',
      );
      assert.equal(await vault.read.totalEscrow(), escrowBefore, 'escrow must be untouched');
      assert.equal(await vault.read.getNextIntentId(), nextIdBefore, '_nextIntentId unchanged');
    });
  });

  // ─── 3. cancel by creator ───────────────────────────────────────────

  describe('cancelDuelIntent — creator cancels', () => {
    it('refunds exactly and closes the intent', async () => {
      const { vault, player1, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      const balBefore = await vault.read.balances([player1.account.address]);
      const escrowBefore = await vault.read.totalEscrow();

      await vault.write.cancelDuelIntent([intentId], { account: player1.account });

      assert.equal(
        (await vault.read.balances([player1.account.address])) - balBefore,
        TIER_1.amount,
        'balance refunded exactly',
      );
      assert.equal(
        escrowBefore - (await vault.read.totalEscrow()),
        TIER_1.amount,
        'escrow decreased by entry amount',
      );

      const f = await vault.read.readDuelIntent([intentId]);
      assert.equal(f[5], false, 'intent.open is false');
    });

    it('emits DuelIntentCancelled event', async () => {
      const { vault, player1, publicClient, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h1 = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h1 }));

      const h2 = await vault.write.cancelDuelIntent([intentId], { account: player1.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: h2 });

      const event = receipt.logs
        .map((l: any) => {
          try {
            return decodeEventLog({
              data: l.data,
              topics: l.topics,
              abi: Artifact_CryptoDuelsVault.abi,
            });
          } catch {
            return null;
          }
        })
        .filter(
          (e: any): e is NonNullable<typeof e> =>
            e !== null && e.eventName === 'DuelIntentCancelled',
        );
      assert.ok(event.length >= 1, 'DuelIntentCancelled event emitted');
    });

    it('accounting invariant holds post-cancel', async () => {
      const { vault, player1, usdc, owner, publicClient } = await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const balBefore = await vault.read.balances([player1.account.address]);
      const escrowBefore = await vault.read.totalEscrow();
      const usdcBefore = await usdc.read.balanceOf([vault.address]);
      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await vault.write.cancelDuelIntent([intentId], { account: player1.account });

      assert.equal(
        await vault.read.balances([player1.account.address]),
        balBefore,
        'balance restored',
      );
      assert.equal(await vault.read.totalEscrow(), escrowBefore, 'escrow restored');
      // USDC balance of the vault must be unchanged — the create locked,
      // the cancel refunded, and no token transfer occurred.
      assert.equal(
        await usdc.read.balanceOf([vault.address]),
        usdcBefore,
        'USDC.balanceOf(vault) must be unchanged',
      );
    });
  });

  // ─── 4. cancel by third party ───────────────────────────────────────

  describe('cancelDuelIntent — third party', () => {
    it('reverts with NotIntentOwner', async () => {
      const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await assert.rejects(
        vault.write.cancelDuelIntent([intentId], { account: player2.account }),
        /NotIntentOwner/,
      );
    });
  });

  // ─── 5. cancel twice ────────────────────────────────────────────────

  describe('cancelDuelIntent — double cancel', () => {
    it('second cancel reverts with IntentNotOpen', async () => {
      const { vault, player1, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await vault.write.cancelDuelIntent([intentId], { account: player1.account });
      await assert.rejects(
        vault.write.cancelDuelIntent([intentId], { account: player1.account }),
        /IntentNotOpen/,
      );
    });
  });

  // ─── 6. expire before TTL ───────────────────────────────────────────

  describe('expireDuelIntent — before TTL', () => {
    it('reverts with IntentNotExpired', async () => {
      const { vault, player1, owner, testClient, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await testClient.request({ method: 'evm_increaseTime', params: [toHex(30n)] });
      await testClient.mine({ blocks: 1 });

      await assert.rejects(
        vault.write.expireDuelIntent([intentId], { account: player1.account }),
        /IntentNotExpired/,
      );
    });
  });

  // ─── 7. expire after TTL — anyone can call ──────────────────────────

  describe('expireDuelIntent — after TTL', () => {
    it('refunds exactly and is callable by anyone after 60 seconds', async () => {
      const { vault, player1, owner, outsider, testClient, publicClient } =
        await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      const escrowBefore = await vault.read.totalEscrow();
      const balBefore = await vault.read.balances([player1.account.address]);

      await testClient.request({ method: 'evm_increaseTime', params: [toHex(61n)] });
      await testClient.mine({ blocks: 1 });

      await vault.write.expireDuelIntent([intentId], { account: outsider.account });

      assert.equal(
        (await vault.read.balances([player1.account.address])) - balBefore,
        TIER_1.amount,
        'balance refunded exactly',
      );
      assert.equal(
        escrowBefore - (await vault.read.totalEscrow()),
        TIER_1.amount,
        'escrow decreased by entry amount',
      );

      const f = await vault.read.readDuelIntent([intentId]);
      assert.equal(f[5], false, 'intent.open is false');
    });

    it('emits DuelIntentExpired event', async () => {
      const { vault, player1, publicClient, owner, testClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h1 = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h1 }));

      await testClient.request({ method: 'evm_increaseTime', params: [toHex(61n)] });
      await testClient.mine({ blocks: 1 });

      const h2 = await vault.write.expireDuelIntent([intentId], { account: player1.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: h2 });

      const event = receipt.logs
        .map((l: any) => {
          try {
            return decodeEventLog({
              data: l.data,
              topics: l.topics,
              abi: Artifact_CryptoDuelsVault.abi,
            });
          } catch {
            return null;
          }
        })
        .filter(
          (e: any): e is NonNullable<typeof e> => e !== null && e.eventName === 'DuelIntentExpired',
        );
      assert.ok(event.length >= 1, 'DuelIntentExpired event emitted');
    });
  });

  // ─── 8. expire twice ────────────────────────────────────────────────

  describe('expireDuelIntent — double expire', () => {
    it('second expire reverts with IntentNotOpen', async () => {
      const { vault, player1, owner, testClient, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await testClient.request({ method: 'evm_increaseTime', params: [toHex(61n)] });
      await testClient.mine({ blocks: 1 });
      await vault.write.expireDuelIntent([intentId], { account: player1.account });

      await assert.rejects(
        vault.write.expireDuelIntent([intentId], { account: player1.account }),
        /IntentNotOpen/,
      );
    });
  });

  // ─── 9. MAX_OPEN_INTENTS_PER_PLAYER (3) ─────────────────────────────

  describe('createDuelIntent — max open intents', () => {
    it('4th open intent reverts with TooManyOpenIntents', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      await vault.write.createDuelIntent([5, 1], { account: player1.account });
      await vault.write.createDuelIntent([0, 1], { account: player1.account });
      await vault.write.createDuelIntent([1, 1], { account: player1.account });

      assert.equal(
        Number(await vault.read.getOpenIntentCount([player1.account.address])),
        3,
        '3 open intents allowed',
      );

      await assert.rejects(
        vault.write.createDuelIntent([2, 1], { account: player1.account }),
        /TooManyOpenIntents/,
      );
    });

    it('after cancelling one, a 4th intent succeeds again', async () => {
      const { vault, player1, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      // Create 3 intents
      await vault.write.createDuelIntent([5, 1], { account: player1.account });
      await vault.write.createDuelIntent([0, 1], { account: player1.account });
      const h3 = await vault.write.createDuelIntent([1, 1], { account: player1.account });
      const id3 = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h3 }));

      // Cancel the 3rd one
      await vault.write.cancelDuelIntent([id3], { account: player1.account });

      assert.equal(
        Number(await vault.read.getOpenIntentCount([player1.account.address])),
        2,
        'count decreased after cancel',
      );

      // Now 4th should succeed (count is 2, creating makes 3)
      const h4 = await vault.write.createDuelIntent([2, 1], { account: player1.account });
      assert.ok(typeof h4 === 'string' && h4.startsWith('0x'), '4th intent created');
    });
  });

  // ─── 10. invalid tier and game type ──────────────────────────────────

  describe('createDuelIntent — validation', () => {
    it('tier 0 reverts with InvalidTier (zero-tier guard)', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await assert.rejects(
        vault.write.createDuelIntent([5, 0], { account: player1.account }),
        /InvalidTier/,
      );
    });

    it('non-existent tier reverts with InvalidTier (amount == 0)', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await assert.rejects(
        vault.write.createDuelIntent([5, 99], { account: player1.account }),
        /InvalidTier/,
      );
    });

    it('invalid game type reverts with InvalidGameType', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await assert.rejects(
        vault.write.createDuelIntent([42, 1], { account: player1.account }),
        /InvalidGameType/,
      );
    });
  });

  // ─── 11. paused contract ────────────────────────────────────────────

  describe('createDuelIntent — pause behavior', () => {
    it('paused contract rejects create', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      await vault.write.pause({ account: owner.account });

      await assert.rejects(
        vault.write.createDuelIntent([5, 1], { account: player1.account }),
        /EnforcedPause/,
      );
    });

    it('expire works when paused (refunds never blockable)', async () => {
      const { vault, player1, owner, outsider, testClient, publicClient } =
        await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await vault.write.pause({ account: owner.account });
      await testClient.request({ method: 'evm_increaseTime', params: [toHex(61n)] });
      await testClient.mine({ blocks: 1 });

      const h2 = await vault.write.expireDuelIntent([intentId], { account: outsider.account });
      assert.ok(
        typeof h2 === 'string' && h2.startsWith('0x'),
        'expireDuelIntent must return tx hash',
      );

      const f = await vault.read.readDuelIntent([intentId]);
      assert.equal(f[5], false, 'intent.open is false');
    });

    it('cancel works when paused', async () => {
      const { vault, player1, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      const h = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const intentId = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h }));

      await vault.write.pause({ account: owner.account });
      await vault.write.cancelDuelIntent([intentId], { account: player1.account });

      const f = await vault.read.readDuelIntent([intentId]);
      assert.equal(f[5], false, 'intent.open is false after cancel while paused');
    });
  });

  // ─── 12. two players independently ──────────────────────────────────

  describe('createDuelIntent — multiple players', () => {
    it('independent intents do not interfere', async () => {
      const { vault, player1, player2, owner, publicClient } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      // Player 1 creates intents
      const h1a = await vault.write.createDuelIntent([5, 1], { account: player1.account });
      const _h1b = await vault.write.createDuelIntent([0, 1], { account: player1.account });
      assert.equal(
        Number(await vault.read.getOpenIntentCount([player1.account.address])),
        2,
        'player1 has 2 open intents',
      );

      // Player 2 creates intents independently
      const h2a = await vault.write.createDuelIntent([5, 1], { account: player2.account });
      const _h2b = await vault.write.createDuelIntent([0, 1], { account: player2.account });
      assert.equal(
        Number(await vault.read.getOpenIntentCount([player2.account.address])),
        2,
        'player2 has 2 open intents',
      );

      // Each player can still create a 3rd
      const _h1c = await vault.write.createDuelIntent([1, 1], { account: player1.account });
      const _h2c = await vault.write.createDuelIntent([1, 1], { account: player2.account });
      assert.equal(
        Number(await vault.read.getOpenIntentCount([player1.account.address])),
        3,
        'player1 can reach 3',
      );
      assert.equal(
        Number(await vault.read.getOpenIntentCount([player2.account.address])),
        3,
        'player2 can reach 3',
      );

      // Both hit the cap
      await assert.rejects(
        vault.write.createDuelIntent([2, 1], { account: player1.account }),
        /TooManyOpenIntents/,
      );
      await assert.rejects(
        vault.write.createDuelIntent([2, 1], { account: player2.account }),
        /TooManyOpenIntents/,
      );

      // They can cancel independently - use actual intentIds from events
      const id1a = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h1a }));
      const id2a = getIntentId(await publicClient.waitForTransactionReceipt({ hash: h2a }));

      await vault.write.cancelDuelIntent([id1a], { account: player1.account });
      await vault.write.cancelDuelIntent([id2a], { account: player2.account });

      assert.equal(
        Number(await vault.read.getOpenIntentCount([player1.account.address])),
        2,
        'player1 back to 2',
      );
      assert.equal(
        Number(await vault.read.getOpenIntentCount([player2.account.address])),
        2,
        'player2 back to 2',
      );
    });

    it('different tiers lock different amounts per player', async () => {
      const { vault, player1, player2, owner } = await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      await vault.write.createDuelIntent([5, 2], { account: player1.account });
      await vault.write.createDuelIntent([5, 1], { account: player2.account });

      const escrow = await vault.read.totalEscrow();
      assert.equal(escrow, TIER_2.amount + TIER_1.amount, 'escrow = tier2 + tier1 amounts');
    });
  });

  // ─── uint96 guard ─────────────────────────────────────────────────────

  describe('createDuelIntent — uint96 guard', () => {
    it('rejects amounts larger than uint96 max with AmountTooLarge', async () => {
      const { vault, player1, owner } = await withDepositsFixture();

      // Set a tier above uint96 max (2^96 - 1 ≈ 7.9e28) — setTier accepts
      // uint256, so we can push past the uint96 truncation boundary.
      const uint96Max = 2n ** 96n - 1n;
      await vault.write.setTier([1, uint96Max + 1n, 0, true], {
        account: owner.account,
      });
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      // The revert must be AmountTooLarge, not InsufficientBalance.
      // AmountTooLarge fires before InsufficientBalance.
      await assert.rejects(
        vault.write.createDuelIntent([5, 1], { account: player1.account }),
        /AmountTooLarge/,
      );
    });
  });

  // ─── Edge cases: non-existent intent IDs ──────────────────────────────

  describe('cancelDuelIntent / expireDuelIntent — non-existent id', () => {
    it('cancelDuelIntent(999) reverts with IntentNotOpen', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await assert.rejects(
        vault.write.cancelDuelIntent([999n], { account: player1.account }),
        /IntentNotOpen/,
      );
    });

    it('expireDuelIntent(999) reverts with IntentNotOpen', async () => {
      const { vault, player1, testClient } = await withDepositsFixture();
      // Warp time past any possible expiresAt — the struct is zeroed so
      // expiresAt is 0 which is in the past, but the open guard fires first.
      await testClient.request({ method: 'evm_increaseTime', params: [toHex(999999n)] });
      await testClient.mine({ blocks: 1 });
      await assert.rejects(
        vault.write.expireDuelIntent([999n], { account: player1.account }),
        /IntentNotOpen/,
      );
    });
  });

  describe('readDuelIntent — non-existent id', () => {
    it('readDuelIntent(999) returns zeroed struct without reverting', async () => {
      const { vault } = await withDepositsFixture();
      const f = await vault.read.readDuelIntent([999n]);
      assert.equal(f[0], zeroAddress, 'player is zero address');
      assert.equal(f[1], 0n, 'amount is 0');
      assert.equal(f[2], 0n, 'expiresAt is 0');
      assert.equal(Number(f[3]), 0, 'tier is 0');
      assert.equal(Number(f[4]), 0, 'gameType is 0');
      assert.equal(f[5], false, 'open is false');
    });
  });
});

const zeroAddress = '0x0000000000000000000000000000000000000000';
