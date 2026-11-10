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
import { DUEL_FIELD, INTENT_FIELD, TIER_1 } from './helpers/constants.js';
import { withDepositsFixture } from './helpers/fixtures.js';

const CHESS = 3;
const PONG = 4;
const COIN_FLIP = 0;
const NEVER_CONFIGURED = 6;
const ZERO_HASH = `0x${'0'.repeat(64)}`;
const MAX_OPEN_INTENTS = 3;

type Vault = Awaited<ReturnType<typeof withDepositsFixture>>['vault'];
type Player = Awaited<ReturnType<typeof withDepositsFixture>>['player1'];

/** Deploy, deposit for both players, and configure the two skill game types. */
async function skillFixture() {
  const f = await withDepositsFixture();
  await f.vault.write.setSkillGameType([CHESS, true], { account: f.owner.account });
  await f.vault.write.setSkillGameType([PONG, true], { account: f.owner.account });
  return f;
}

/** The next intent id, read from the contract: the counter starts at 0, not 1. */
async function nextIntentId(vault: Vault): Promise<bigint> {
  return vault.read.getNextIntentId();
}

/** Open a skill intent and return the id the contract assigned to it. */
async function openSkillIntent(vault: Vault, player: Player, gameType = CHESS) {
  const intentId = await nextIntentId(vault);
  await vault.write.createDuelIntent([gameType, TIER_1.id], { account: player.account });
  return intentId;
}

/** Assert a write reverts, naming the expected error. */
async function expectRevert(promise: Promise<unknown>, pattern: RegExp, message?: string) {
  await assert.rejects(
    promise,
    (err: unknown) => {
      assert.match((err as Error).message, pattern);
      return true;
    },
    message,
  );
}

/** The duel as a positional tuple: [p1, p2, amount, gameType, tier, status, block, vrfHash, ...]. */
async function readDuel(vault: Vault, duelId: bigint) {
  const duel = await vault.read.duels([duelId]);
  return {
    player1: duel[DUEL_FIELD.player1],
    player2: duel[DUEL_FIELD.player2],
    gameType: duel[DUEL_FIELD.gameType],
    status: duel[DUEL_FIELD.status],
    vrfRequestHash: duel[DUEL_FIELD.vrfRequestHash],
  };
}

describe('Intent path — skill games', () => {
  it('a configured skill game opens an intent', async () => {
    const { vault, player1 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();

    const intentId = await openSkillIntent(vault, player1);

    // A call that does not revert proves nothing on its own: assert the intent
    // exists and the money moved, or this test would also pass on a no-op.
    const intent = await vault.read.readDuelIntent([intentId]);
    assert.equal(intent[INTENT_FIELD.open], true, 'the intent is open');
    assert.equal(await vault.read.totalEscrow(), escrowBefore + TIER_1.amount);
  });

  it('the intent is open and escrows one tier from the creator', async () => {
    const { vault, player1 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();

    const intentId = await openSkillIntent(vault, player1);

    const intent = await vault.read.readDuelIntent([intentId]);
    // Positional tuple: [player1, amount, expiresAt, tier, gameType, open]
    assert.equal(intent[INTENT_FIELD.gameType], CHESS, 'gameType');
    assert.equal(intent[INTENT_FIELD.open], true, 'open');
    assert.equal(await vault.read.totalEscrow(), escrowBefore + TIER_1.amount);
  });

  it('an unconfigured skill game is still refused: the rule fails closed', async () => {
    const { vault, owner, player1 } = await skillFixture();
    await vault.write.setSkillGameType([PONG, false], { account: owner.account });

    await expectRevert(
      vault.write.createDuelIntent([PONG, TIER_1.id], { account: player1.account }),
      /InvalidGameType/,
    );
  });

  it('a game type nobody ever configured is refused, not treated as skill', async () => {
    // The fallback chain must not let an unknown value through just because it is
    // absent from the skill mapping: absent means chance, and chance means the
    // resolver must know it.
    const { vault, player1 } = await skillFixture();

    await expectRevert(
      vault.write.createDuelIntent([NEVER_CONFIGURED, TIER_1.id], { account: player1.account }),
      /InvalidGameType/,
    );
  });

  it('a skill intent is joined with no RON and creates the duel', async () => {
    const { vault, player1, player2 } = await skillFixture();

    const intentId = await openSkillIntent(vault, player1);
    await vault.write.joinDuel([intentId], { account: player2.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.player1.toLowerCase(), player1.account.address.toLowerCase());
    assert.equal(duel.player2.toLowerCase(), player2.account.address.toLowerCase());
  });

  it('the joined skill duel requests no randomness and escrows both sides', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();

    const intentId = await openSkillIntent(vault, player1);
    await vault.write.joinDuel([intentId], { account: player2.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.vrfRequestHash, ZERO_HASH, 'a skill duel must not request randomness');
    assert.equal(
      await vault.read.totalEscrow(),
      escrowBefore + TIER_1.amount * 2n,
      'both entries are escrowed after the join',
    );
  });

  it('joining a skill intent with RON is refused: there is nowhere for it to go', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const intentId = await openSkillIntent(vault, player1);

    await expectRevert(
      vault.write.joinDuel([intentId], { account: player2.account, value: 1n }),
      /RonNotAcceptedForSkillGames/,
    );
  });

  it('a chance intent still requires the VRF fee and then requests randomness', async () => {
    const { vault, player1, player2 } = await skillFixture();
    const vrfFee = await vault.read.vrfFeeFallback();
    const intentId = await openSkillIntent(vault, player1, COIN_FLIP);

    await expectRevert(
      vault.write.joinDuel([intentId], { account: player2.account }),
      /VrfFeeRequired/,
      'a chance intent must not be joinable for free',
    );

    await vault.write.joinDuel([intentId], { account: player2.account, value: vrfFee });
    const duel = await readDuel(vault, 1n);
    assert.notEqual(duel.vrfRequestHash, ZERO_HASH, 'a chance duel must request randomness');
  });

  it('the same player cannot join their own skill intent', async () => {
    const { vault, player1 } = await skillFixture();
    const intentId = await openSkillIntent(vault, player1);

    await expectRevert(
      vault.write.joinDuel([intentId], { account: player1.account }),
      /CannotJoinOwnIntent/,
    );
  });

  it('skill intents count against the per-player cap like any other', async () => {
    // The cap protects the queue from one player flooding it. A skill intent
    // escrows the same money as a chance one, so it must count the same.
    const { vault, player1 } = await skillFixture();

    for (let i = 0; i < MAX_OPEN_INTENTS; i += 1) {
      await openSkillIntent(vault, player1);
    }

    await expectRevert(
      vault.write.createDuelIntent([CHESS, TIER_1.id], { account: player1.account }),
      /TooManyOpenIntents/,
    );
  });

  it('a chance game the admin marks as skill is played as a skill duel', async () => {
    // Reclassifying a game is a deliberate admin capability, not an accident: 46
    // existing tests configure gameType 5 this way. What matters is that the whole
    // path follows the configuration consistently, with no VRF request left behind.
    const { vault, owner, player1, player2 } = await skillFixture();
    await vault.write.setSkillGameType([COIN_FLIP, true], { account: owner.account });

    const intentId = await openSkillIntent(vault, player1, COIN_FLIP);
    await vault.write.joinDuel([intentId], { account: player2.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.gameType, COIN_FLIP);
    assert.equal(duel.vrfRequestHash, ZERO_HASH, 'the configuration decides, not the game name');
  });

  it('the operator path validates the game type too, so it cannot create unresolvable duels', async () => {
    // createDuel used to trust its caller. An operator that passed a game type no
    // resolver knows would request randomness for it and leave an ACTIVE duel whose
    // resolution reverts.
    const { vault, operator, player1, player2 } = await skillFixture();

    await expectRevert(
      vault.write.createDuel(
        [player1.account.address, player2.account.address, NEVER_CONFIGURED, TIER_1.id],
        { account: operator.account },
      ),
      /InvalidGameType/,
    );
  });

  it('the operator path still accepts a configured skill game, with no VRF request', async () => {
    // The guard must reject only what is unplayable. Proving the rejection without
    // proving the acceptance would leave the operator unable to create skill duels.
    const { vault, operator, player1, player2 } = await skillFixture();

    await vault.write.createDuel(
      [player1.account.address, player2.account.address, CHESS, TIER_1.id],
      { account: operator.account, value: 0n },
    );

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.gameType, CHESS, 'gameType preserved');
    assert.equal(duel.vrfRequestHash, ZERO_HASH, 'a skill duel requests no randomness');
  });

  it('the operator path refuses RON for a skill game, since the vault never holds it', async () => {
    const { vault, operator, player1, player2 } = await skillFixture();

    await expectRevert(
      vault.write.createDuel([player1.account.address, player2.account.address, CHESS, TIER_1.id], {
        account: operator.account,
        value: 1n,
      }),
      /RonNotAcceptedForSkillGames/,
    );
  });

  it('cancelling a skill intent returns the escrow and frees the cap slot', async () => {
    // The per-player cap is a money gate: an intent that cannot be cancelled
    // without giving the slot back would let a player lock themselves out.
    const { vault, player1 } = await skillFixture();
    const escrowBefore = await vault.read.totalEscrow();
    const balanceBefore = await vault.read.balances([player1.account.address]);

    const intentId = await openSkillIntent(vault, player1);
    await vault.write.cancelDuelIntent([intentId], { account: player1.account });

    assert.equal(await vault.read.totalEscrow(), escrowBefore, 'escrow returned');
    assert.equal(
      await vault.read.balances([player1.account.address]),
      balanceBefore,
      'balance restored',
    );

    // The slot must be reusable: three fresh intents still fit under the cap.
    for (let i = 0; i < MAX_OPEN_INTENTS; i += 1) {
      await openSkillIntent(vault, player1);
    }
  });
});
