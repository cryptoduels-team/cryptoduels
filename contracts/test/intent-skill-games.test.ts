/**
 * The intent path used to admit only chance games, so no duel could be proven end
 * to end on a testnet whose VRF coordinator never fulfils. Skill duels resolve by
 * attestation and need no oracle at all — and the vault already knew how to join
 * them: `joinDuel` has a skill branch that skips the randomness request. Only the
 * validation stood in the way.
 *
 * These tests pin the new rule: a skill game type configured by the admin is
 * accepted, an unconfigured one is still refused, and the chance path is untouched.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TIER_1 } from './helpers/constants.js';
import { withDepositsFixture } from './helpers/fixtures.js';

const CHESS = 3;
const PONG = 4;
const COIN_FLIP = 0;

/** Deploy, deposit for both players, and configure the two skill game types. */
async function skillFixture() {
  const f = await withDepositsFixture();
  await f.vault.write.setSkillGameType([CHESS, true], { account: f.owner.account });
  await f.vault.write.setSkillGameType([PONG, true], { account: f.owner.account });
  return f;
}

/** The next intent id, read from the contract: the counter starts at 0, not 1. */
async function nextIntentId(vault: {
  read: { getNextIntentId(): Promise<bigint> };
}): Promise<bigint> {
  return vault.read.getNextIntentId();
}

function rejectReason(err: unknown): string {
  return (err as Error).message;
}

describe('Intent path — skill games', () => {
  it('a configured skill game opens an intent', async () => {
    const { vault, player1 } = await skillFixture();

    await assert.doesNotReject(
      vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account }),
    );
  });

  it('the intent is open and escrows one tier from the creator', async () => {
    const { vault, player1 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();

    const intentId = await nextIntentId(vault);
    await vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account });

    const intent = await vault.read.readDuelIntent([intentId]);
    // Positional tuple: [player1, amount, expiresAt, tier, gameType, open]
    assert.equal(intent[4], CHESS, 'gameType');
    assert.equal(intent[5], true, 'open');
    assert.equal(await vault.read.totalEscrow(), escrowBefore + TIER_1.amount);
  });

  it('an unconfigured skill game is still refused: the rule fails closed', async () => {
    const { vault, owner, player1 } = await skillFixture();
    await vault.write.setSkillGameType([PONG, false], { account: owner.account });

    await assert.rejects(
      vault.write.createDuelIntent([PONG, TIER_1.id], { account: player1.account }),
      (err: unknown) => {
        assert.match(rejectReason(err), /InvalidGameType/);
        return true;
      },
    );
  });

  it('a skill intent is joined with no RON and creates the duel', async () => {
    const { vault, player1, player2 } = await skillFixture();

    const intentId = await nextIntentId(vault);
    await vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account });
    await assert.doesNotReject(vault.write.joinDuel([intentId], { account: player2.account }));

    const duel = await vault.read.duels([1n]);
    assert.equal(duel[0].toLowerCase(), player1.account.address.toLowerCase());
    assert.equal(duel[1].toLowerCase(), player2.account.address.toLowerCase());
  });

  it('the joined skill duel requests no randomness and escrows both sides', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();

    const intentId = await nextIntentId(vault);
    await vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account });
    await vault.write.joinDuel([intentId], { account: player2.account });

    const duel = await vault.read.duels([1n]);
    assert.equal(
      duel[7],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      'a skill duel must not request randomness',
    );
    assert.equal(
      await vault.read.totalEscrow(),
      escrowBefore + TIER_1.amount * 2n,
      'both entries are escrowed after the join',
    );
  });

  it('joining a skill intent with RON is refused: there is nowhere for it to go', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const intentId = await nextIntentId(vault);
    await vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account });

    await assert.rejects(
      vault.write.joinDuel([intentId], { account: player2.account, value: 1n }),
      (err: unknown) => {
        assert.match(rejectReason(err), /RonNotAcceptedForSkillGames/);
        return true;
      },
    );
  });

  it('a chance intent still requires the VRF fee and then requests randomness', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const vrfFee = await vault.read.vrfFeeFallback();
    const intentId = await nextIntentId(vault);

    await vault.write.createDuelIntent([COIN_FLIP, TIER_1.id], { account: player1.account });

    await assert.rejects(
      vault.write.joinDuel([intentId], { account: player2.account }),
      (err: unknown) => {
        assert.match(rejectReason(err), /VrfFeeRequired/);
        return true;
      },
      'a chance intent must not be joinable for free',
    );

    await vault.write.joinDuel([intentId], { account: player2.account, value: vrfFee });
    const duel = await vault.read.duels([1n]);
    assert.notEqual(
      duel[7],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      'a chance duel must request randomness',
    );
  });

  it('the same player cannot join their own skill intent', async () => {
    const { vault, player1 } = await skillFixture();
    const intentId = await nextIntentId(vault);
    await vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account });

    await assert.rejects(
      vault.write.joinDuel([intentId], { account: player1.account }),
      (err: unknown) => {
        assert.match(rejectReason(err), /CannotJoinOwnIntent/);
        return true;
      },
    );
  });
});
