/**
 * The skill/chance classification is a term of the match, not a setting.
 *
 * Eleven reads of `isSkillGameType[gameType]` used to happen around a duel, nine of
 * them deciding something mid-duel. An admin flipping that mapping inside a duel's
 * life could take away every exit: skill resolution reverts NotSkillGame,
 * cancelDuel reverts PlayerCancelUnavailable, and the fallback reverts because the
 * resolver does not know the game type. Both blind judges of the judgment day found
 * this independently (JD-001, JD-002).
 *
 * The fix freezes the classification when the duel is created, the same way
 * feeBpsAtMatch already freezes the commission. These tests prove the flip is now
 * harmless in both directions.
 *
 * NOT covered: the legacy fallback, where a duel with snapshot 0 reads the mapping.
 * A duel deployed before this field does exist — duel 1 on the Saigon vault
 * `0x9889…af14`, chess, created 2026-10-22 — so the fallback is live, not
 * theoretical. It resolves correctly today because chess is still configured as a
 * skill game; what it does not do is survive a flip, which is the residual risk the
 * field removes for every duel created from now on. Creating such a duel in a test
 * would mean writing storage by hand, which asserts the test's own arithmetic
 * rather than the contract's, so it is verified by reading `_isSkillDuel` instead.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DUEL_FIELD, TIER_1 } from './helpers/constants.js';
import { withDepositsFixture } from './helpers/fixtures.js';

const CHESS = 3;
const COIN_FLIP = 0;
const ZERO_HASH = `0x${'0'.repeat(64)}`;

type Fixture = Awaited<ReturnType<typeof withDepositsFixture>>;
type Vault = Fixture['vault'];

async function skillFixture() {
  const f = await withDepositsFixture();
  await f.vault.write.setSkillGameType([CHESS, true], { account: f.owner.account });
  return f;
}

async function openIntent(vault: Vault, player: Fixture['player1'], gameType = CHESS) {
  const intentId = await vault.read.getNextIntentId();
  await vault.write.createDuelIntent([gameType, TIER_1.id], { account: player.account });
  return intentId;
}

async function readDuel(vault: Vault, duelId: bigint) {
  const duel = await vault.read.duels([duelId]);
  return {
    gameType: duel[DUEL_FIELD.gameType],
    status: duel[DUEL_FIELD.status],
    vrfRequestHash: duel[DUEL_FIELD.vrfRequestHash],
  };
}

describe('Skill classification is frozen at creation', () => {
  it('an intent keeps its classification when the admin flips the mapping mid-window', async () => {
    // JD-001: the joiner used to be charged a real VRF fee for a duel the resolver
    // would refuse, because joinDuel re-read the mapping up to 60 s later.
    const { vault, owner, player1, player2 } = await skillFixture();

    const intentId = await openIntent(vault, player1);
    await vault.write.setSkillGameType([CHESS, false], { account: owner.account });
    await vault.write.joinDuel([intentId], { account: player2.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.vrfRequestHash, ZERO_HASH, 'no randomness was requested');
    assert.equal(duel.gameType, CHESS);
  });

  it('a chance intent keeps demanding the VRF fee when the admin flips it to skill', async () => {
    // The mirror case: a joiner must not get a free duel by racing an admin change.
    const { vault, owner, player1, player2 } = await skillFixture();
    await vault.write.setSkillGameType([COIN_FLIP, false], { account: owner.account });

    const intentId = await openIntent(vault, player1, COIN_FLIP);
    await vault.write.setSkillGameType([COIN_FLIP, true], { account: owner.account });

    await assert.rejects(
      vault.write.joinDuel([intentId], { account: player2.account }),
      (err: unknown) => {
        assert.match((err as Error).message, /VrfFeeRequired/);
        return true;
      },
      'an intent opened as chance must still owe its fee',
    );
  });

  it('an active skill duel can still be resolved after the mapping is flipped', async () => {
    // JD-002: this used to revert NotSkillGame, leaving the duel with no exit but an
    // operator cancel or a fee-charging expiry.
    const { vault, owner, operator, player1, player2 } = await skillFixture();

    const intentId = await openIntent(vault, player1);
    await vault.write.joinDuel([intentId], { account: player2.account });
    await vault.write.setSkillGameType([CHESS, false], { account: owner.account });

    await vault.write.resolveSkillDuel([1n, 1, `0x${'11'.repeat(32)}`], {
      account: operator.account,
    });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.status, 2, 'RESOLVED');
  });

  it('an active skill duel can still be cancelled by its player after the flip', async () => {
    const { vault, owner, player1, player2, testClient } = await skillFixture();

    const intentId = await openIntent(vault, player1);
    await vault.write.joinDuel([intentId], { account: player2.account });
    await vault.write.setSkillGameType([CHESS, false], { account: owner.account });
    await testClient.mine({ blocks: 301 });

    await vault.write.cancelDuel([1n], { account: player1.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.status, 3, 'CANCELLED');
  });

  it('the operator cannot announce a fallback on a frozen skill duel after the flip', async () => {
    // announceFallback guards with the snapshot too. Without the freeze, flipping the
    // mapping would let the fallback path be announced for a skill duel, and the
    // resolver would then revert because it does not know the game type.
    const { vault, owner, operator, player1, player2 } = await skillFixture();

    const intentId = await openIntent(vault, player1);
    await vault.write.joinDuel([intentId], { account: player2.account });
    await vault.write.setSkillGameType([CHESS, false], { account: owner.account });

    await assert.rejects(
      vault.write.announceFallback([1n], { account: operator.account }),
      (err: unknown) => {
        assert.match((err as Error).message, /FallbackNotForSkillGames/);
        return true;
      },
      'a frozen skill duel must never take the chance fallback path',
    );
  });

  it('the operator path freezes the classification it was created with', async () => {
    const { vault, owner, operator, player1, player2 } = await skillFixture();

    await vault.write.createDuel(
      [player1.account.address, player2.account.address, CHESS, TIER_1.id],
      { account: operator.account, value: 0n },
    );
    await vault.write.setSkillGameType([CHESS, false], { account: owner.account });

    const duel = await readDuel(vault, 1n);
    assert.equal(duel.vrfRequestHash, ZERO_HASH, 'still a skill duel after the flip');
    assert.equal(duel.gameType, CHESS);
  });

  it('a chance duel created by the operator keeps requesting randomness after a flip', async () => {
    const { vault, owner, operator, player1, player2 } = await skillFixture();
    const vrfFee = await vault.read.vrfFeeFallback();

    await vault.write.createDuel(
      [player1.account.address, player2.account.address, COIN_FLIP, TIER_1.id],
      { account: operator.account, value: vrfFee },
    );
    await vault.write.setSkillGameType([COIN_FLIP, true], { account: owner.account });

    const duel = await readDuel(vault, 1n);
    assert.notEqual(duel.vrfRequestHash, ZERO_HASH, 'the snapshot wins over the mapping');
  });
});
