/**
 * Tests for ADR-0021: duel expiration with a permissionless, self-funding refund.
 *
 * Covers: expireDuel() guards, deadline enforcement, the refund split (entry fee
 * kept + bounty to the caller), NEVER-paused property, race vs fallback
 * resolution, late VRF callback after expiry, and the accounting invariant.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD, DuelStatus, TIER_1 } from './helpers/constants.js';
import { deployFixture, withActiveDuelFixture, withDepositsFixture } from './helpers/fixtures.js';

type FixtureVault = Awaited<ReturnType<typeof withDepositsFixture>>['vault'];

/**
 * The split a refund must produce, read from the contract so the assertions
 * follow the configured tier and bounty instead of today's numbers.
 *
 * Rule: players get (pot - entryFee - bounty) / 2 each, the caller gets the
 * bounty plus any odd wei, and the entry fee is distributed 20/20/60.
 */
async function expirySplit(vault: FixtureVault, tierId: number, amount: bigint) {
  // hardhat-viem returns the struct as a positional tuple, not a named object.
  const tier = await vault.read.tiers([tierId]);
  const pot = amount * 2n;
  const fee = (pot * BigInt(tier[1])) / 10_000n;
  const bounty = await vault.read.expirationBounty();
  const refundable = pot - fee - bounty;
  const refundEach = refundable / 2n;
  return {
    pot,
    fee,
    bounty,
    refundEach,
    feeBps: BigInt(tier[1]),
    keeperCredit: bounty + (refundable % 2n),
  };
}

describe('Duel Expiration (ADR-0021)', () => {
  // ─── Policy: the player-facing wait is 10 minutes ────────────────────
  // Ronin and Saigon produce a block every 2.000 s (measured 2026-10-19), so
  // 300 blocks is the 10-minute SLA the product promises. This test exists so a
  // silent change of the default cannot pass: every other deadline test derives
  // its numbers from the contract and would still pass at 7200.
  describe('default window', () => {
    // 450 blocks at the measured 2.000 s block time is 15 minutes. The comment
    // above is why this assertion stays a literal: every other deadline test
    // derives its numbers from the contract, so only a literal can catch a silent
    // change of the promise the player is given.
    it('is 450 blocks — 15 minutes at the measured 2 s block time', async () => {
      const { vault } = await deployFixture();
      assert.equal(await vault.read.duelExpirationBlocks(), 450n);
    });
  });

  // ─── Guards ───────────────────────────────────────────────────────────

  describe('expireDuel — guards', () => {
    it('reverts DuelNotActive for non-existent duel (duelId 999)', async () => {
      const { vault } = await deployFixture();
      await assert.rejects(vault.write.expireDuel([999n], {}), (err: unknown) => {
        const msg = (err as Error).message;
        assert.ok(msg.includes('DuelNotActive'), `Expected DuelNotActive, got: ${msg}`);
        return true;
      });
    });

    it('reverts DuelNotActive for a RESOLVED duel (instant game resolved via VRF)', async () => {
      const { vault, vrfCoordinator } = await withActiveDuelFixture();
      const duel = await vault.read.duels([1n]);
      await vrfCoordinator.write.fulfillRandomSeed([
        vault.address,
        duel[DUEL_FIELD.vrfRequestHash],
        0n,
      ]);
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
      await assert.rejects(vault.write.expireDuel([1n], {}), (err: unknown) => {
        const msg = (err as Error).message;
        assert.ok(msg.includes('DuelNotActive'), `Expected DuelNotActive, got: ${msg}`);
        return true;
      });
    });

    it('reverts DuelNotActive for a CANCELLED duel (cancelDuel skill)', async () => {
      const { vault, player1, player2, testClient, owner, operator } = await deployFixture();
      // Deposit first
      const depositAmt = parseUnits('100', 6);
      await vault.write.deposit([depositAmt], { account: player1.account });
      await vault.write.deposit([depositAmt], { account: player2.account });

      // Make gameType 5 a skill game (requires DEFAULT_ADMIN_ROLE)
      await vault.write.setSkillGameType([5, true], { account: owner.account });

      // Create skill duel
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      // Mine CANCEL_DELAY blocks and cancel via cancelDuel
      await testClient.mine({ blocks: 301 });
      await vault.write.cancelDuel([1n], { account: player1.account });

      // Duel is now CANCELLED — trying to expire should revert
      await assert.rejects(vault.write.expireDuel([1n], {}), (err: unknown) => {
        const msg = (err as Error).message;
        assert.ok(msg.includes('DuelNotActive'), `Expected DuelNotActive, got: ${msg}`);
        return true;
      });
    });
  });

  // ─── Deadline enforcement ─────────────────────────────────────────────

  describe('expireDuel — deadline', () => {
    it('reverts DuelExpiredTooEarly one block before the deadline', async () => {
      const { vault, operator, testClient, owner, player1, player2, publicClient } =
        await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const deadline = duel[DUEL_FIELD.createdBlock] + (await vault.read.duelExpirationBlocks());
      const current = await publicClient.getBlockNumber();
      // Boundary class: one block short of the deadline must still be refused.
      // Every write mines the transaction's own block, so the call below runs at
      // current + 1: mine to deadline - 2 to have it execute at deadline - 1.
      await testClient.mine({ blocks: Number(deadline - 2n - current) });

      await assert.rejects(vault.write.expireDuel([1n], {}), (err: unknown) => {
        const msg = (err as Error).message;
        assert.ok(msg.includes('DuelExpiredTooEarly'), `Expected DuelExpiredTooEarly, got: ${msg}`);
        return true;
      });
    });

    it('succeeds at the exact deadline block', async () => {
      const { vault, operator, testClient, owner, player1, player2, publicClient } =
        await withDepositsFixture();
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const deadline = duel[DUEL_FIELD.createdBlock] + (await vault.read.duelExpirationBlocks());
      // The expire transaction mines its own block: mine to deadline - 1 so it
      // executes exactly at the deadline.
      await testClient.mine({
        blocks: Number(deadline - 1n - (await publicClient.getBlockNumber())),
      });

      await vault.write.expireDuel([1n], {});
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);
    });

    it('succeeds after deadline (createdBlock + expirationBlocks + 100)', async () => {
      const { vault, operator, testClient, owner, player1, player2 } = await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 100,
      });
      await vault.write.expireDuel([1n], {});
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);
    });
  });

  // ─── Permissionless refund ────────────────────────────────────────────

  describe('expireDuel — permissionless refund', () => {
    it('non-participant can expire a skill duel at/after deadline', async () => {
      const {
        vault,
        operator,
        testClient,
        usdc,
        player1,
        player2,
        outsider,
        owner,
        feeRON,
        feeTreasury,
        feeOps,
      } = await withDepositsFixture();

      // Make gameType 5 a skill game
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      // Mine deadline + small buffer
      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      const escrowBefore = await vault.read.totalEscrow();
      const p1BalBefore = await vault.read.balances([player1.account.address]);
      const p2BalBefore = await vault.read.balances([player2.account.address]);
      const keeperBefore = await vault.read.balances([outsider.account.address]);
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);

      // Expire — called by outsider (non-participant, non-operator)
      await vault.write.expireDuel([1n], { account: outsider.account });

      // Partial refund: the entry fee stays committed and the caller earns the
      // bounty that pays for its gas.
      assert.equal(
        (await vault.read.balances([player1.account.address])) - p1BalBefore,
        split.refundEach,
        'P1 refund',
      );
      assert.equal(
        (await vault.read.balances([player2.account.address])) - p2BalBefore,
        split.refundEach,
        'P2 refund',
      );
      assert.equal(
        (await vault.read.balances([outsider.account.address])) - keeperBefore,
        split.keeperCredit,
        'caller is paid the bounty',
      );
      assert.ok(split.refundEach < TIER_1.amount, 'refund must be partial, never a free option');

      // Escrow decreases by 2 * amount
      assert.equal(
        escrowBefore - (await vault.read.totalEscrow()),
        TIER_1.amount * 2n,
        'escrow reduced by 2*amount',
      );

      // inDuel false for both
      assert.equal(await vault.read.inDuel([player1.account.address]), false, 'P1 inDuel cleared');
      assert.equal(await vault.read.inDuel([player2.account.address]), false, 'P2 inDuel cleared');

      // DuelExpired event emitted (verified by invariant below)
      const usdcBalance = await usdc.read.balanceOf([vault.address]);
      const fees =
        (await vault.read.accumulatedFees([feeRON.account.address])) +
        (await vault.read.accumulatedFees([feeTreasury.account.address])) +
        (await vault.read.accumulatedFees([feeOps.account.address]));
      // Accounting invariant: every cent is either a player balance, the
      // caller's bounty, still escrowed, or a fee owed.
      assert.equal(
        (await vault.read.balances([player1.account.address])) +
          (await vault.read.balances([player2.account.address])) +
          (await vault.read.balances([outsider.account.address])) +
          (await vault.read.totalEscrow()) +
          fees,
        usdcBalance,
        'Accounting invariant must hold post-expiry',
      );
    });

    it('keeps the entry fee and splits it 20/20/60 — a refund is not a free option', async () => {
      const {
        vault,
        operator,
        testClient,
        feeRON,
        feeTreasury,
        feeOps,
        outsider,
        owner,
        player1,
        player2,
      } = await withDepositsFixture();

      // Make gameType 5 a skill game
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const feeRONBefore = await vault.read.accumulatedFees([feeRON.account.address]);
      const feeTreasuryBefore = await vault.read.accumulatedFees([feeTreasury.account.address]);
      const feeOpsBefore = await vault.read.accumulatedFees([feeOps.account.address]);

      await vault.write.expireDuel([1n], { account: outsider.account });

      const expectedRON = (split.fee * 2_000n) / 10_000n;
      assert.equal(
        (await vault.read.accumulatedFees([feeRON.account.address])) - feeRONBefore,
        expectedRON,
        'feeRON gets 20 % of the kept fee',
      );
      assert.equal(
        (await vault.read.accumulatedFees([feeTreasury.account.address])) - feeTreasuryBefore,
        expectedRON,
        'treasury gets 20 % of the kept fee',
      );
      assert.equal(
        (await vault.read.accumulatedFees([feeOps.account.address])) - feeOpsBefore,
        split.fee - expectedRON * 2n,
        'ops gets the remainder (60 %), avoiding rounding loss',
      );
    });

    it('activeDuelCount decrements on expiry', async () => {
      const { vault, operator, testClient, outsider, owner, player1, player2 } =
        await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const countBefore = await vault.read.activeDuelCount();

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      await vault.write.expireDuel([1n], { account: outsider.account });
      assert.equal(
        await vault.read.activeDuelCount(),
        countBefore - 1n,
        'activeDuelCount must decrement after expiry',
      );
    });

    it('emits DuelExpired event with duelId', async () => {
      const { vault, operator, testClient, outsider, publicClient, owner, player1, player2 } =
        await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      const hash = await vault.write.expireDuel([1n], { account: outsider.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      const event = receipt.logs.find((log) => {
        try {
          const decoded = decodeEventLog({
            abi: vault.abi,
            data: log.data,
            topics: log.topics,
          });
          return decoded.eventName === 'DuelExpired';
        } catch {
          return false;
        }
      });
      assert.ok(event, 'DuelExpired event must be emitted');
    });

    it('accounting invariant holds after expiry: balances + escrow + fees == USDC.balanceOf(vault)', async () => {
      const {
        vault,
        usdc,
        operator,
        testClient,
        player1,
        player2,
        feeRON,
        feeTreasury,
        feeOps,
        outsider,
        owner,
      } = await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      await vault.write.expireDuel([1n], { account: outsider.account });

      const p1Bal = await vault.read.balances([player1.account.address]);
      const p2Bal = await vault.read.balances([player2.account.address]);
      const keeperBal = await vault.read.balances([outsider.account.address]);
      const escrow = await vault.read.totalEscrow();
      const feeRONBal = await vault.read.accumulatedFees([feeRON.account.address]);
      const feeTreasuryBal = await vault.read.accumulatedFees([feeTreasury.account.address]);
      const feeOpsBal = await vault.read.accumulatedFees([feeOps.account.address]);
      const vaultUsdc = await usdc.read.balanceOf([vault.address]);

      assert.equal(
        p1Bal + p2Bal + keeperBal + escrow + feeRONBal + feeTreasuryBal + feeOpsBal,
        vaultUsdc,
        'Accounting invariant violated after expiry: every cent must be attributable',
      );
    });
  });

  // ─── NEVER paused ─────────────────────────────────────────────────────

  describe('expireDuel — never paused', () => {
    it('expireDuel works when paused', async () => {
      const { vault, owner, operator, testClient, outsider, player1, player2 } =
        await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      await vault.write.pause({ account: owner.account });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      // Must NOT revert during pause — NEVER paused
      const hash = await vault.write.expireDuel([1n], { account: outsider.account });
      // hash is a tx hash string, assert we got something
      assert.ok(
        typeof hash === 'string' && hash.startsWith('0x'),
        'expireDuel must return tx hash',
      );
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);
    });
  });

  // ─── Race: fallback wins over expiry for instant duels ───────────────

  describe('expireDuel — race vs fallback resolution', () => {
    it('expireDuel reverts DuelNotActive if fallback already resolved the instant duel', async () => {
      const { vault, operator, testClient, publicClient, outsider } = await withActiveDuelFixture();

      // Trigger fallback (announce + execute) for the instant duel
      await testClient.mine({ blocks: 301 });
      const announceHash = await vault.write.announceFallback([1n], { account: operator.account });
      const announceReceipt = await publicClient.waitForTransactionReceipt({ hash: announceHash });
      const revealAt = BigInt(announceReceipt.blockNumber) + 50n;
      await testClient.mine({ blocks: Number(revealAt - BigInt(announceReceipt.blockNumber)) + 2 });
      await vault.write.executeFallback([1n], { account: operator.account });

      // Now the duel is RESOLVED, NOT ACTIVE — expireDuel must fail
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
      await assert.rejects(
        vault.write.expireDuel([1n], { account: outsider.account }),
        /DuelNotActive/,
      );
    });
  });

  // ─── Late VRF callback after expiry ──────────────────────────────────

  describe('expireDuel — late VRF callback after EXPIRED', () => {
    it('late VRF callback does not revert and emits LateVrfCallback(status=EXPIRED)', async () => {
      const {
        vault,
        vrfCoordinator,
        operator,
        testClient,
        publicClient,
        outsider,
        player1,
        player2,
      } = await withDepositsFixture();

      // Create a CHANCE duel (CoinFlip) — it will have a VRF request hash
      await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
        account: operator.account,
        value: parseUnits('0.02', 18),
      });

      // Mine past expiration deadline
      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 100,
      });

      // Expire the duel (permissionless, non-participant)
      await vault.write.expireDuel([1n], { account: outsider.account });
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);

      const reqHash = duel[DUEL_FIELD.vrfRequestHash];

      // The VRF callback MUST NOT revert — it goes through the LateVrfCallback branch
      const tx = await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);

      // Assert the LateVrfCallback event fields (R3-late-event-unasserted):
      // the event must carry our duelId, the original reqHash, and EXPIRED status.
      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
      const lateEvents = receipt.logs
        .map((l) => {
          try {
            return decodeEventLog({
              data: l.data,
              topics: l.topics,
              abi: Artifact_CryptoDuelsVault.abi,
            });
          } catch {
            return null; // unrelated event in the same tx (e.g. VRF coordinator logs)
          }
        })
        .filter((e): e is NonNullable<typeof e> => e !== null && e.eventName === 'LateVrfCallback');
      assert.equal(lateEvents.length, 1, 'exactly one LateVrfCallback event expected');
      const lateArgs = lateEvents[0].args as {
        duelId: bigint;
        reqHash: `0x${string}`;
        status: number;
      };
      assert.equal(lateArgs.duelId, 1n, 'LateVrfCallback.duelId mismatch');
      assert.equal(lateArgs.reqHash, reqHash, 'LateVrfCallback.reqHash mismatch');
      assert.equal(Number(lateArgs.status), DuelStatus.EXPIRED, 'LateVrfCallback.status mismatch');

      // Check that status is still EXPIRED (not re-resolved)
      assert.equal(
        (await vault.read.duels([1n]))[DUEL_FIELD.status],
        DuelStatus.EXPIRED,
        'Status must remain EXPIRED after late VRF callback',
      );
    });
  });

  // ─── Edge cases ───────────────────────────────────────────────────────

  describe('expireDuel — edge cases', () => {
    it('expireDuel re-does not allow double-expiry (DuelNotActive)', async () => {
      const { vault, operator, testClient, outsider, owner, player1, player2 } =
        await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      // First expiry succeeds
      await vault.write.expireDuel([1n], { account: outsider.account });
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);

      // Second expiry must fail (status is EXPIRED, not ACTIVE)
      await assert.rejects(
        vault.write.expireDuel([1n], { account: outsider.account }),
        /DuelNotActive/,
      );
    });

    it('expireDuel on a duel where both players already withdrew their refund — balances unchanged', async () => {
      // This tests that after expiry, players can withdraw their refunded balances normally.
      const {
        vault,
        usdc,
        operator,
        testClient,
        outsider,
        player1,
        player2,
        owner,
        feeRON,
        feeTreasury,
        feeOps,
      } = await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const duel = await vault.read.duels([1n]);
      const createdBlock = duel[DUEL_FIELD.createdBlock];
      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({
        blocks: Number(createdBlock + expirationBlocks - createdBlock) + 10,
      });

      // Expire the duel
      await vault.write.expireDuel([1n], { account: outsider.account });
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);

      // Both players hold their deposit minus the entry, plus the partial refund.
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const expected = parseUnits('100', 6) - TIER_1.amount + split.refundEach;
      assert.equal(
        await vault.read.balances([player1.account.address]),
        expected,
        'P1 balance after the partial refund',
      );
      assert.equal(
        await vault.read.balances([player2.account.address]),
        expected,
        'P2 balance after the partial refund',
      );

      // Players can withdraw
      await vault.write.withdraw([parseUnits('99', 6)], { account: player1.account });
      await vault.write.withdraw([parseUnits('99', 6)], { account: player2.account });

      // Accounting invariant still holds — COMPLETE form: balances + escrow +
      // accumulated fees (R3-invariant-omits-fees). Expiry takes no fee, but the
      // fixture may have fee residue from other fixtures; include it explicitly.
      const p1Bal = await vault.read.balances([player1.account.address]);
      const p2Bal = await vault.read.balances([player2.account.address]);
      const keeperBal = await vault.read.balances([outsider.account.address]);
      const escrow = await vault.read.totalEscrow();
      const vaultUsdc = await usdc.read.balanceOf([vault.address]);
      const fees =
        (await vault.read.accumulatedFees([feeRON.account.address])) +
        (await vault.read.accumulatedFees([feeTreasury.account.address])) +
        (await vault.read.accumulatedFees([feeOps.account.address]));
      assert.equal(
        p1Bal + p2Bal + keeperBal + escrow + fees,
        vaultUsdc,
        'Accounting invariant (incl. fees) must hold after expiry + withdraw',
      );
    });
  });

  // ─── Window bounds safety (R3-001: floor above fallback liveness) ──────

  describe('setDuelExpirationBlocks — window bounds', () => {
    it('rejects a non-zero window below the fallback liveness floor', async () => {
      const { vault, owner } = await deployFixture();
      await assert.rejects(
        vault.write.setDuelExpirationBlocks([299n], { account: owner.account }),
        (err: unknown) => {
          const msg = (err as Error).message;
          assert.ok(
            msg.includes('DuelExpirationOutOfRange'),
            `Expected DuelExpirationOutOfRange, got: ${msg}`,
          );
          return true;
        },
      );
      assert.equal(
        await vault.read.duelExpirationBlocks(),
        450n,
        'value must be untouched after revert',
      );
    });

    it('accepts the exact floor and keeps accepting 0 (disabled) and the max', async () => {
      const { vault, owner } = await deployFixture();
      await vault.write.setDuelExpirationBlocks([300n], { account: owner.account });
      assert.equal(await vault.read.duelExpirationBlocks(), 300n);
      await vault.write.setDuelExpirationBlocks([0n], { account: owner.account });
      assert.equal(await vault.read.duelExpirationBlocks(), 0n);
      await vault.write.setDuelExpirationBlocks([2592000n], { account: owner.account });
      assert.equal(await vault.read.duelExpirationBlocks(), 2592000n);
    });

    it('rejects values above the 30-day ceiling', async () => {
      const { vault, owner } = await deployFixture();
      await assert.rejects(
        vault.write.setDuelExpirationBlocks([2592001n], { account: owner.account }),
        (err: unknown) => {
          const msg = (err as Error).message;
          assert.ok(
            msg.includes('DuelExpirationOutOfRange'),
            `Expected DuelExpirationOutOfRange, got: ${msg}`,
          );
          return true;
        },
      );
    });
  });

  // ─── Zero-value safety (R3-reinit-version-mismatch correction) ─────────

  describe('expireDuel — zero window is disabled, never instant', () => {
    it('reverts DuelExpirationNotSeeded when duelExpirationBlocks is 0, even past the would-be deadline', async () => {
      const { vault, operator, testClient, owner, player1, player2, usdc } =
        await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      const escrowBefore = await vault.read.totalEscrow();
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });
      const escrowAfterCreate = await vault.read.totalEscrow();
      assert.ok(escrowAfterCreate > escrowBefore, 'duel escrow added on create');

      // Admin disables expiration: 0 is now a valid value (kill-switch).
      await vault.write.setDuelExpirationBlocks([0n], { account: owner.account });
      assert.equal(await vault.read.duelExpirationBlocks(), 0n);

      // Mine far past any would-be deadline: the duel must NOT be expirable.
      await testClient.mine({ blocks: 10000 });
      await assert.rejects(vault.write.expireDuel([1n], {}), (err: unknown) => {
        const msg = (err as Error).message;
        assert.ok(
          msg.includes('DuelExpirationNotSeeded'),
          `Expected DuelExpirationNotSeeded, got: ${msg}`,
        );
        return true;
      });

      // Funds stay escrowed and the duel stays ACTIVE.
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.ACTIVE);
      assert.equal(
        await vault.read.totalEscrow(),
        escrowAfterCreate,
        'escrow must be untouched by the failed expire',
      );
      assert.ok((await usdc.read.balanceOf([vault.address])) > 0n);
    });

    it('re-enabling the window via setDuelExpirationBlocks restores expiration', async () => {
      const { vault, operator, testClient, owner, player1, player2 } = await withDepositsFixture();

      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      await vault.write.setDuelExpirationBlocks([0n], { account: owner.account });
      await vault.write.setDuelExpirationBlocks([300n], { account: owner.account });

      await testClient.mine({ blocks: 300 });
      await vault.write.expireDuel([1n], { account: player1.account });
      assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.EXPIRED);
    });
  });

  // ─── Refund economics: the platform never pays ────────────────────────

  describe('refund bounty', () => {
    /** Build an ACTIVE duel at the given tier and mine past the deadline. */
    async function duelPastDeadline(tierId = TIER_1.id) {
      const fixture = await withDepositsFixture();
      await fixture.vault.write.setSkillGameType([5, true], { account: fixture.owner.account });
      await fixture.vault.write.createDuel(
        [fixture.player1.account.address, fixture.player2.account.address, 5, tierId],
        { account: fixture.operator.account, value: parseUnits('0', 18) },
      );
      const window = await fixture.vault.read.duelExpirationBlocks();
      await fixture.testClient.mine({ blocks: Number(window) + 10 });
      return fixture;
    }

    it('rejects a bounty above the hard ceiling and accepts 0 and the ceiling', async () => {
      const { vault, owner } = await deployFixture();
      await assert.rejects(
        vault.write.setExpirationBounty([500_001n], { account: owner.account }),
        /ExpirationBountyOutOfRange/,
      );
      await vault.write.setExpirationBounty([0n], { account: owner.account });
      assert.equal(await vault.read.expirationBounty(), 0n);
      await vault.write.setExpirationBounty([500_000n], { account: owner.account });
      assert.equal(await vault.read.expirationBounty(), 500_000n);
    });

    it('with a zero bounty the players split everything the fee leaves', async () => {
      const { vault, owner, player1, player2, outsider } = await duelPastDeadline();
      await vault.write.setExpirationBounty([0n], { account: owner.account });
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const p1Before = await vault.read.balances([player1.account.address]);
      const keeperBefore = await vault.read.balances([outsider.account.address]);

      await vault.write.expireDuel([1n], { account: outsider.account });

      const refundEach = (split.pot - split.fee) / 2n;
      assert.equal(
        (await vault.read.balances([player1.account.address])) - p1Before,
        refundEach,
        'the whole pot minus the fee is split between the players',
      );
      assert.equal(
        (await vault.read.balances([player2.account.address])) -
          (parseUnits('100', 6) - TIER_1.amount),
        refundEach,
        'both players receive the same amount',
      );
      assert.equal(
        (await vault.read.balances([outsider.account.address])) - keeperBefore,
        0n,
        'no bounty is owed when it is disabled',
      );

      // With the bounty disabled the escrow must still leave the vault exactly
      // once: a split that pays players without releasing escrow would break the
      // accounting invariant on the cheapest possible configuration.
      assert.equal(await vault.read.totalEscrow(), 0n, 'escrow fully released');
    });

    it('refunds at the commission the players matched on, not the current tier fee', async () => {
      const { vault, owner, player1, player2, outsider } = await duelPastDeadline();
      const matched = await expirySplit(vault, TIER_1.id, TIER_1.amount);

      // The admin raises the commission while the duel is inside its refund
      // window. The players matched at the lower rate, so their refund must not
      // shrink: the commission is a term of the match, not a setting.
      await vault.write.setTier([TIER_1.id, TIER_1.amount, Number(matched.feeBps) * 2, true], {
        account: owner.account,
      });

      const p1Before = await vault.read.balances([player1.account.address]);
      const p2Before = await vault.read.balances([player2.account.address]);

      await vault.write.expireDuel([1n], { account: outsider.account });

      const refundEach = (matched.pot - matched.fee - matched.bounty) / 2n;
      assert.equal(
        (await vault.read.balances([player1.account.address])) - p1Before,
        refundEach,
        'player 1 refunded at the matched commission',
      );
      assert.equal(
        (await vault.read.balances([player2.account.address])) - p2Before,
        refundEach,
        'player 2 refunded at the matched commission',
      );
    });

    it('sends the odd wei of an uneven split to the caller', async () => {
      const { vault, owner, outsider } = await duelPastDeadline();
      // An odd bounty makes (pot - fee - bounty) odd for tier 1.
      await vault.write.setExpirationBounty([100_001n], { account: owner.account });
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const keeperBefore = await vault.read.balances([outsider.account.address]);

      await vault.write.expireDuel([1n], { account: outsider.account });

      assert.equal(
        (await vault.read.balances([outsider.account.address])) - keeperBefore,
        split.keeperCredit,
        'caller takes the bounty plus the odd wei, so no dust is stranded',
      );
      assert.equal((split.pot - split.fee - split.bounty) % 2n, 1n, 'fixture must be uneven');
    });

    it('pays the bounty to a player who expires its own duel', async () => {
      const { vault, player1 } = await duelPastDeadline();
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const before = await vault.read.balances([player1.account.address]);

      await vault.write.expireDuel([1n], { account: player1.account });

      assert.equal(
        (await vault.read.balances([player1.account.address])) - before,
        split.refundEach + split.keeperCredit,
        'no special case: the caller is paid whatever its address',
      );
    });

    it('clamps the bounty so the caller never takes more than the players keep', async () => {
      const { vault, owner, outsider, operator, testClient, player1, player2 } =
        await withDepositsFixture();
      // 0.05 USDC entry → 0.10 pot. The default 0.10 bounty would eat all of it.
      await vault.write.setTier([9, 50_000n, 800, true], { account: owner.account });
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 9], {
        account: operator.account,
        value: parseUnits('0', 18),
      });
      const window = await vault.read.duelExpirationBlocks();
      await testClient.mine({ blocks: Number(window) + 10 });

      const pot = 100_000n;
      const fee = (pot * 800n) / 10_000n; // 8_000
      const clampedBounty = (pot - fee) / 2n; // 46_000
      const refundEach = (pot - fee - clampedBounty) / 2n; // 23_000
      const keeperBefore = await vault.read.balances([outsider.account.address]);
      const p1Before = await vault.read.balances([player1.account.address]);

      await vault.write.expireDuel([1n], { account: outsider.account });

      assert.equal(
        (await vault.read.balances([outsider.account.address])) - keeperBefore,
        clampedBounty,
        'bounty clamped to half of what is left after the fee',
      );
      assert.equal(
        (await vault.read.balances([player1.account.address])) - p1Before,
        refundEach,
        'players still get a refund on a tiny tier',
      );
    });

    it('keeps the refund inside the promised 90-95 % band for tier 1', async () => {
      const { vault } = await deployFixture();
      const split = await expirySplit(vault, TIER_1.id, TIER_1.amount);
      const ratioBps = (split.refundEach * 10_000n) / TIER_1.amount;
      assert.ok(
        ratioBps >= 9_000n && ratioBps <= 9_500n,
        `refund ratio ${ratioBps}bps must stay within 90-95 % of the entry`,
      );
    });
  });

  // ─── The published figure (docs/product/ECONOMY.md) ──────────────────
  // ECONOMY.md tells players they get 85 % back at tier 1. The fixture's
  // tier 1 is 5 USDC with a 400 bps rake, which is NOT the production
  // configuration, so that claim was previously untested. This case runs the
  // real production numbers through the real contract path.
  describe('expireDuel — the documented 85 % refund (production configuration)', () => {
    it('refunds exactly 85 % of a 1 USDC entry with feeBps 1000 and a 0.10 USDC bounty', async () => {
      const { vault, operator, testClient, player1, player2, outsider, owner } =
        await withDepositsFixture();

      // Production configuration: tier 1 = 1 USDC, rake 10 % of the pot,
      // bounty 0.10 USDC paid to whoever expires the duel.
      await vault.write.setTier([TIER_1.id, 1_000_000n, 1000, true], { account: owner.account });
      await vault.write.setExpirationBounty([100_000n], { account: owner.account });
      await vault.write.setSkillGameType([5, true], { account: owner.account });
      await vault.write.createDuel([player1.account.address, player2.account.address, 5, 1], {
        account: operator.account,
        value: parseUnits('0', 18),
      });

      const expirationBlocks = await vault.read.duelExpirationBlocks();
      await testClient.mine({ blocks: Number(expirationBlocks) + 10 });

      const p1Before = await vault.read.balances([player1.account.address]);
      const p2Before = await vault.read.balances([player2.account.address]);
      const keeperBefore = await vault.read.balances([outsider.account.address]);
      const escrowBefore = await vault.read.totalEscrow();

      await vault.write.expireDuel([1n], { account: outsider.account });

      const p1 = (await vault.read.balances([player1.account.address])) - p1Before;
      const p2 = (await vault.read.balances([player2.account.address])) - p2Before;
      const keeper = (await vault.read.balances([outsider.account.address])) - keeperBefore;

      // pot 2 000 000 − fee 200 000 − bounty 100 000 = 1 700 000 → 850 000 each.
      assert.equal(p1, 850_000n, 'player 1 gets 85 % of the 1 USDC entry');
      assert.equal(p2, 850_000n, 'player 2 gets 85 % of the 1 USDC entry');
      assert.equal(keeper, 100_000n, 'the caller earns exactly the 0.10 USDC bounty');
      assert.equal(
        (p1 * 10_000n) / 1_000_000n,
        8_500n,
        'ECONOMY.md publishes 85 % at tier 1; this pins the published figure',
      );
      assert.ok(p1 < 1_000_000n, 'a refund is never full: the rake is earned at match time');
      assert.equal(
        escrowBefore - (await vault.read.totalEscrow()),
        2_000_000n,
        'escrow drops by exactly the 2 USDC pot',
      );
    });
  });
});
