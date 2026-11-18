/**
 * Tests for ADR-0036 slice 1: the per-player queue entry.
 *
 * Covers the three promises the entry makes: it locks exactly the tier amount,
 * it can always be taken back (even while the vault is paused), and an abandoned
 * entry cannot hold a stake past its TTL because `releaseExpiredEntry` liquidates
 * it for anyone (ADR-0037).
 *
 * NOT covered here: duel creation from two entries (slice 2) and the deletion of
 * the intent path (slice 3).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DUEL_FIELD, DuelStatus, TIER_1, TIER_2 } from './helpers/constants.js';
import { withActiveDuelFixture, withDepositsFixture } from './helpers/fixtures.js';
import { findQueueSettled } from './helpers/queue-settled.js';

const GAME_COINFLIP = 0;
const GAME_DICE = 1;

describe('Queue entries (ADR-0036 slice 1)', () => {
  describe('enterQueue', () => {
    it('locks exactly the tier amount and records the entry', async () => {
      const { vault, player1 } = await withDepositsFixture();

      const balBefore = await vault.read.balances([player1.account.address]);
      const escrowBefore = await vault.read.totalEscrow();

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });

      const balAfter = await vault.read.balances([player1.account.address]);
      const escrowAfter = await vault.read.totalEscrow();
      assert.equal(balBefore - balAfter, TIER_1.amount, 'balance decreased by exactly the entry');
      assert.equal(escrowAfter - escrowBefore, TIER_1.amount, 'escrow increased by the entry');

      const entry = await vault.read.queueEntryOf([player1.account.address]);
      assert.equal(entry.amount, TIER_1.amount);
      assert.equal(Number(entry.tier), TIER_1.id);
      assert.equal(Number(entry.gameType), GAME_COINFLIP);
      assert.ok(entry.expiresAt > 0n, 'entry has an expiry');
    });

    it('refuses a second live entry so the matcher cannot see a stale tier', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });

      await assert.rejects(
        vault.write.enterQueue([GAME_DICE, TIER_2.id], { account: player1.account }),
        /AlreadyQueued/,
      );
    });

    it('refuses an unknown tier and an unknown game type', async () => {
      const { vault, player1 } = await withDepositsFixture();

      await assert.rejects(
        vault.write.enterQueue([GAME_COINFLIP, 9], { account: player1.account }),
        /TierNotActive|InvalidTier/,
      );
      await assert.rejects(
        vault.write.enterQueue([99, TIER_1.id], { account: player1.account }),
        /InvalidGameType/,
      );
    });

    it('refuses when the balance does not cover the entry', async () => {
      const { vault, outsider } = await withDepositsFixture();
      await assert.rejects(
        vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: outsider.account }),
        /InsufficientBalance/,
      );
    });

    it('refuses while the vault is paused', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      await vault.write.pause({ account: owner.account });
      await assert.rejects(
        vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account }),
        /EnforcedPause/,
      );
    });
  });

  describe('leaveQueue', () => {
    it('returns the stake and clears the entry', async () => {
      const { vault, player1 } = await withDepositsFixture();
      const before = await vault.read.balances([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await vault.write.leaveQueue({ account: player1.account });

      const after = await vault.read.balances([player1.account.address]);
      assert.equal(after, before, 'balance is exactly restored');
      const entry = await vault.read.queueEntryOf([player1.account.address]);
      assert.equal(entry.expiresAt, 0n, 'entry is gone');
    });

    it('works while paused: a pause must never trap a player', async () => {
      const { vault, player1, owner } = await withDepositsFixture();
      const before = await vault.read.balances([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await vault.write.pause({ account: owner.account });
      await vault.write.leaveQueue({ account: player1.account });

      assert.equal(await vault.read.balances([player1.account.address]), before);
    });

    it('reverts when there is no entry to leave', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await assert.rejects(vault.write.leaveQueue({ account: player1.account }), /NoQueueEntry/);
    });
  });

  describe('expired entries', () => {
    /** Move the chain past the queue TTL so the entry is no longer live. */
    const letEntryExpire = async (publicClient: {
      request: (args: never) => Promise<unknown>;
    }): Promise<void> => {
      await publicClient.request({ method: 'evm_increaseTime', params: [601] } as never);
      await publicClient.request({ method: 'evm_mine', params: [] } as never);
    };

    // The bug this pins: an expired entry is not "no entry". Re-entering used to
    // charge the new stake and leave the old one escrowed with no owner, so the
    // USDC was gone for good. Nothing in the system could pay it back.
    it('re-entering after expiry returns the previous stake, tier change included', async () => {
      const { vault, player1, publicClient } = await withDepositsFixture();
      const before = await vault.read.balances([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await letEntryExpire(publicClient as never);

      // A different tier on purpose: the refund must use the OLD amount, not the
      // new one, or a tier change silently moves money between players' stakes.
      const reEnterHash = await vault.write.enterQueue([GAME_DICE, TIER_2.id], {
        account: player1.account,
      });

      const after = await vault.read.balances([player1.account.address]);
      assert.equal(after, before - TIER_2.amount, 'only the new stake is held');
      const escrow = await vault.read.totalEscrow();
      assert.equal(escrow, TIER_2.amount, 'escrow holds exactly the one live entry');

      // The old entry's settlement is observable with its OLD amount: an indexer
      // replaying QueueSettled must see the stake that left escrow, not the new one.
      const receipt = await publicClient.waitForTransactionReceipt({ hash: reEnterHash });
      const settledLog = findQueueSettled(receipt);
      assert.ok(settledLog, 'the re-entry settlement emits QueueSettled');
      assert.equal(settledLog.args.player.toLowerCase(), player1.account.address.toLowerCase());
      assert.equal(settledLog.args.amount, TIER_1.amount, 'settled amount is the OLD stake');
    });

    it('anyone can release an expired entry the player abandoned', async () => {
      const { vault, player1, player2, publicClient } = await withDepositsFixture();
      const before = await vault.read.balances([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await letEntryExpire(publicClient as never);

      // Not the owner, not the operator: the whole point is that cleanup does not
      // depend on the player coming back or on a privileged role.
      const releaseHash = await vault.write.releaseExpiredEntry([player1.account.address], {
        account: player2.account,
      });

      assert.equal(
        await vault.read.balances([player1.account.address]),
        before,
        'full stake returned, no fee and no bounty',
      );
      const entry = await vault.read.queueEntryOf([player1.account.address]);
      assert.equal(entry.expiresAt, 0n, 'entry is gone');
      assert.equal(await vault.read.totalEscrow(), 0n, 'escrow is clean');

      // The settled fund movement is observable: whatever settles an entry —
      // release, withdraw or re-entering the queue — emits QueueSettled so the
      // off-chain indexer never loses track of escrow returning to balances.
      const receipt = await publicClient.waitForTransactionReceipt({ hash: releaseHash });
      const settledLog = findQueueSettled(receipt);
      assert.ok(settledLog, 'QueueSettled must be emitted when an entry is settled');
      assert.equal(settledLog.args.player.toLowerCase(), player1.account.address.toLowerCase());
      assert.equal(settledLog.args.amount, TIER_1.amount);
    });

    it('refuses to release a live entry: a matcher may already hold it', async () => {
      const { vault, player1, player2 } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });

      await assert.rejects(
        vault.write.releaseExpiredEntry([player1.account.address], { account: player2.account }),
        /QueueEntryNotExpired/,
      );
    });

    it('refuses to release an address that never queued', async () => {
      const { vault, player1, player2 } = await withDepositsFixture();
      await assert.rejects(
        vault.write.releaseExpiredEntry([player2.account.address], { account: player1.account }),
        /NoQueueEntry/,
      );
    });

    // The guarantee the director asked for: recovery must not be an operation.
    // The player pulls their money out and the expired stake comes with it, with no
    // cleanup call, no keeper and no knowledge that the entry expired.
    it('withdrawing settles the expired entry: no cleanup call by anyone', async () => {
      const { vault, player1, publicClient, usdc } = await withDepositsFixture();
      const deposited = await vault.read.balances([player1.account.address]);
      const walletBefore = await usdc.read.balanceOf([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await letEntryExpire(publicClient as never);

      // The escrowed stake is not in `balances`, so this only succeeds if withdraw
      // settled the entry first. That is the whole assertion.
      const withdrawHash = await vault.write.withdraw([deposited], { account: player1.account });

      // The lazy refund is a fund movement and must be observable: the withdraw
      // receipt carries QueueSettled even though nobody called a "leave" function.
      const receipt = await publicClient.waitForTransactionReceipt({ hash: withdrawHash });
      const settledLog = findQueueSettled(receipt);
      assert.ok(settledLog, 'the lazy withdraw settlement emits QueueSettled');
      assert.equal(settledLog.args.player.toLowerCase(), player1.account.address.toLowerCase());
      assert.equal(settledLog.args.amount, TIER_1.amount);

      assert.equal(
        await usdc.read.balanceOf([player1.account.address]),
        walletBefore + deposited,
        'the escrowed stake came back with the withdrawal',
      );
      assert.equal(await vault.read.totalEscrow(), 0n, 'escrow is clean');
      const entry = await vault.read.queueEntryOf([player1.account.address]);
      assert.equal(entry.expiresAt, 0n, 'entry is gone');
    });

    // The composition case: a third party released the stake, so it lives in
    // `balances` now. The original player's withdraw must still succeed against
    // the released entry — a double-settle here would be a real fund bug.
    it('withdraw succeeds after a third party released the entry', async () => {
      const { vault, player1, player2, publicClient, usdc } = await withDepositsFixture();
      const deposited = await vault.read.balances([player1.account.address]);

      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      await letEntryExpire(publicClient as never);
      await vault.write.releaseExpiredEntry([player1.account.address], {
        account: player2.account,
      });
      const afterRelease = await vault.read.balances([player1.account.address]);
      assert.equal(afterRelease, deposited, 'the released stake is back in balances');

      // Full withdrawal after the release: must not re-settle anything or revert.
      await vault.write.withdraw([afterRelease], { account: player1.account });
      assert.equal(
        await vault.read.balances([player1.account.address]),
        0n,
        'balances drained exactly once',
      );
      assert.equal(await vault.read.totalEscrow(), 0n, 'escrow clean after release+withdraw');
      const walletNow = await usdc.read.balanceOf([player1.account.address]);
      assert.ok(walletNow > 0n, 'the funds are in the wallet, not stuck on-chain');
    });

    // The contra-case: settling must depend on the entry having expired. If withdraw
    // cleared a live entry, a waiting player could pull the stake back while the
    // matcher still holds the mark, and the escrow would be short the moment a duel
    // is built from it.
    it('withdrawing leaves a live entry alone', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      const live = await vault.read.queueEntryOf([player1.account.address]);

      await vault.write.withdraw([1n], { account: player1.account });

      const after = await vault.read.queueEntryOf([player1.account.address]);
      assert.equal(after.expiresAt, live.expiresAt, 'live entry untouched');
      assert.equal(after.amount, live.amount, 'stake still escrowed');
      assert.equal(await vault.read.totalEscrow(), TIER_1.amount, 'escrow still backs the entry');
    });
  });

  describe('renewEntry', () => {
    it('extends the expiry of a live entry', async () => {
      const { vault, player1, publicClient } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });
      const first = await vault.read.queueEntryOf([player1.account.address]);

      // Move the chain forward so the renewal lands on a different timestamp.
      await publicClient.request({ method: 'evm_increaseTime', params: [60] } as never);
      await publicClient.request({ method: 'evm_mine', params: [] } as never);
      await vault.write.renewEntry({ account: player1.account });

      const second = await vault.read.queueEntryOf([player1.account.address]);
      assert.ok(second.expiresAt > first.expiresAt, 'expiry moved forward');
    });
  });

  describe('duel lazy expiry on interaction', () => {
    // The guarantee the director asked for: the system cleans itself up while it
    // breathes. When an actor with a stuck duel interacts with the vault, that duel
    // is expired as a side effect — no keeper, no manual action, no enumeration of
    // other people's duels (which would be a gas-bounded DoS vector).
    it("entering the queue expires the actor's own stuck duel and pays them the bounty", async () => {
      const f = await withActiveDuelFixture();
      const { vault, player1, publicClient } = f;
      const balBefore = await vault.read.balances([player1.account.address]);

      const deadline = BigInt(f.receipt.blockNumber) + (await vault.read.duelExpirationBlocks());
      while ((await publicClient.getBlockNumber()) < deadline) {
        await publicClient.request({ method: 'evm_mine', params: [] } as never);
      }

      await vault.write.enterQueue([0, TIER_1.id], { account: player1.account });

      const duel = await vault.read.duels([f.duelId]);
      assert.equal(duel[DUEL_FIELD.status], DuelStatus.EXPIRED, 'the stuck duel expired');
      assert.equal(await vault.read.inDuel([player1.account.address]), false, 'player freed');

      // Expected split derived from the contract itself, per ADR-0021: fee charged
      // as a played duel, bounty to whoever triggered the cleanup — here the player
      // who entered the queue. Nothing hardcoded, so a fee change cannot rot this.
      // The new entry escrow is then charged, so it is subtracted back out.
      const amount = BigInt(duel[DUEL_FIELD.amount]);
      const bounty = await vault.read.expirationBounty();
      const fee = (amount * 2n * BigInt(duel[DUEL_FIELD.feeBpsAtMatch])) / 10_000n;
      const refundEach = (amount * 2n - fee - bounty) / 2n;

      const balAfter = await vault.read.balances([player1.account.address]);
      assert.equal(
        balAfter,
        balBefore + refundEach + bounty - TIER_1.amount,
        'refund + bounty credited, then the new entry escrowed',
      );
      assert.equal(await vault.read.activeDuelCount(), 0n);
      // The only escrow left is the fresh queue entry the player just opened.
      assert.equal(await vault.read.totalEscrow(), TIER_1.amount);
    });

    it("interaction only expires the ACTOR's duel: other stuck duels stay untouched", async () => {
      const f = await withActiveDuelFixture();
      const { vault, usdc, operator, publicClient } = f;
      const deadline = BigInt(f.receipt.blockNumber) + (await vault.read.duelExpirationBlocks());
      while ((await publicClient.getBlockNumber()) < deadline) {
        await publicClient.request({ method: 'evm_mine', params: [] } as never);
      }

      // A third party interacts; player1 and player2's duel must not be expired by
      // it: a global sweep would be a gas-bounded DoS vector and would rob the
      // bounty from the player whose duel it is. The operator has no stuck duel, so
      // the lazy hook is a no-op for them.
      await usdc.write.mint([operator.account.address, TIER_1.amount], {
        account: operator.account,
      });
      await usdc.write.approve([vault.address, TIER_1.amount], { account: operator.account });
      await vault.write.deposit([TIER_1.amount], { account: operator.account });

      const duel = await vault.read.duels([f.duelId]);
      assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE, 'stuck duel stays ACTIVE');
      assert.equal(await vault.read.activeDuelCount(), 1n);
    });
  });

  describe('isReadyFor', () => {
    it('is true only for the exact tier and game the player asked for', async () => {
      const { vault, player1 } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_DICE, TIER_1.id], { account: player1.account });
      const address = player1.account.address;

      assert.equal(await vault.read.isReadyFor([address, TIER_1.id, GAME_DICE]), true);
      assert.equal(await vault.read.isReadyFor([address, TIER_1.id, GAME_COINFLIP]), false);
      assert.equal(await vault.read.isReadyFor([address, TIER_2.id, GAME_DICE]), false);
    });

    it('is false once the entry has expired', async () => {
      const { vault, player1, publicClient } = await withDepositsFixture();
      await vault.write.enterQueue([GAME_COINFLIP, TIER_1.id], { account: player1.account });

      await publicClient.request({ method: 'evm_increaseTime', params: [601] } as never);
      await publicClient.request({ method: 'evm_mine', params: [] } as never);

      assert.equal(
        await vault.read.isReadyFor([player1.account.address, TIER_1.id, GAME_COINFLIP]),
        false,
      );
    });
  });
});
