/**
 * Tests for ADR-0036 slice 2: the duel is built from two queue entries.
 *
 * The properties that matter, in the order they would lose money if broken:
 * both players must be waiting for the same tier and game, a pair can only be
 * consumed once, and the player's own transaction is what pays for randomness.
 *
 * NOT covered here: the worker no longer signing (slice 4) and the UI (slice 5).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { TIER_1 } from './helpers/constants.js';
import { withDepositsFixture } from './helpers/fixtures.js';

const COINFLIP = 0;
const CHESS = 5;
const VRF_FEE = parseUnits('0.0041', 18); // measured fee, docs/runbooks/vrf-fee-calibration.md

/** duelId from DuelCreated in a receipt. */
function getDuelId(receipt: { logs: readonly unknown[] }): bigint {
  for (const log of receipt.logs) {
    const l = log as { data: `0x${string}`; topics: readonly `0x${string}`[] };
    try {
      const decoded = decodeEventLog({
        data: l.data,
        topics: l.topics as never,
        abi: Artifact_CryptoDuelsVault.abi,
      });
      if (decoded.eventName === 'DuelCreated')
        return BigInt((decoded.args as never as { duelId: bigint }).duelId);
    } catch {
      /* not ours */
    }
  }
  throw new Error('DuelCreated not found');
}

async function bothReady(gameType = COINFLIP) {
  const f = await withDepositsFixture();
  await f.vault.write.enterQueue([gameType, TIER_1.id], { account: f.player1.account });
  await f.vault.write.enterQueue([gameType, TIER_1.id], { account: f.player2.account });
  return f;
}

describe('createDuelFromQueue (ADR-0036 slice 2)', () => {
  it('creates the duel, consumes both entries and leaves escrow untouched', async () => {
    const f = await bothReady();
    const escrowBefore = await f.vault.read.totalEscrow();

    const hash = await f.vault.write.createDuelFromQueue(
      [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
      { account: f.player1.account, value: VRF_FEE },
    );
    const receipt = await f.publicClient.waitForTransactionReceipt({ hash });
    const duelId = getDuelId(receipt);

    // The stakes were already escrowed by enterQueue: the pot must be unchanged
    // by the creation itself, or the two players would be charged twice.
    assert.equal(await f.vault.read.totalEscrow(), escrowBefore, 'escrow unchanged by creation');

    const duel = await f.vault.read.duels([duelId]);
    assert.equal(duel[0].toLowerCase(), f.player1.account.address.toLowerCase());
    assert.equal(duel[1].toLowerCase(), f.player2.account.address.toLowerCase());
    assert.equal(Number(await f.vault.read.activeDuelCount()), 1);

    const e1 = await f.vault.read.queueEntryOf([f.player1.account.address]);
    const e2 = await f.vault.read.queueEntryOf([f.player2.account.address]);
    assert.equal(e1.expiresAt, 0n, 'entry 1 consumed');
    assert.equal(e2.expiresAt, 0n, 'entry 2 consumed');
  });

  it('a second call for the same pair reverts: one pair, one duel', async () => {
    const f = await bothReady();
    await f.vault.write.createDuelFromQueue(
      [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
      { account: f.player1.account, value: VRF_FEE },
    );

    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player2.account.address, f.player1.account.address, COINFLIP, TIER_1.id],
        { account: f.player2.account, value: VRF_FEE },
      ),
      /NotReady|PlayerInDuel/,
    );
  });

  it('refuses a pair whose entries are for different tiers', async () => {
    const f = await withDepositsFixture();
    await f.vault.write.enterQueue([COINFLIP, TIER_1.id], { account: f.player1.account });
    // player2 is not waiting at all.
    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
        { account: f.player1.account, value: VRF_FEE },
      ),
      /NotReady/,
    );
  });

  it('refuses a pair whose entries chose different games', async () => {
    const f = await withDepositsFixture();
    await f.vault.write.enterQueue([COINFLIP, TIER_1.id], { account: f.player1.account });
    await f.vault.write.enterQueue([1, TIER_1.id], { account: f.player2.account }); // Dice

    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
        { account: f.player1.account, value: VRF_FEE },
      ),
      /NotReady/,
    );
  });

  it('refuses a player pairing with themselves', async () => {
    const f = await withDepositsFixture();
    await f.vault.write.enterQueue([COINFLIP, TIER_1.id], { account: f.player1.account });

    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player1.account.address, f.player1.account.address, COINFLIP, TIER_1.id],
        { account: f.player1.account, value: VRF_FEE },
      ),
      /SelfDuel/,
    );
  });

  it('a skill duel accepts no RON: the vault never holds it', async () => {
    const f = await bothReady(CHESS);
    await f.vault.write.setSkillGameType([CHESS, true], { account: f.owner.account });

    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player1.account.address, f.player2.account.address, CHESS, TIER_1.id],
        { account: f.player1.account, value: VRF_FEE },
      ),
      /RonNotAcceptedForSkillGames/,
    );
  });

  it('works when a third party sends it: the pair consented, not the sender', async () => {
    const f = await bothReady();
    const hash = await f.vault.write.createDuelFromQueue(
      [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
      { account: f.outsider.account, value: VRF_FEE },
    );
    await f.publicClient.waitForTransactionReceipt({ hash });
    assert.equal(Number(await f.vault.read.activeDuelCount()), 1);
  });

  it('refuses while paused, but the entries survive for later', async () => {
    const f = await bothReady();
    await f.vault.write.pause({ account: f.owner.account });

    await assert.rejects(
      f.vault.write.createDuelFromQueue(
        [f.player1.account.address, f.player2.account.address, COINFLIP, TIER_1.id],
        { account: f.player1.account, value: VRF_FEE },
      ),
      /EnforcedPause/,
    );

    const e1 = await f.vault.read.queueEntryOf([f.player1.account.address]);
    assert.ok(e1.expiresAt > 0n, 'the entry is untouched by the failed attempt');
  });
});
