/**
 * Golden vectors for the canonical seed interpreter.
 *
 * A seed that maps to a game outcome is a money-relevant fact: the frontend
 * shows the result that the on-chain callback paid out. These vectors pin the
 * dispatch (gameType -> plugin) AND the outcome for fixed seeds, so a resolver
 * change that moves a known seed's winner fails here instead of shipping.
 */

import { describe, expect, it } from 'vitest';
import { interpretSeed } from './interpret-seed';

const P1 = '0x1111111111111111111111111111111111111111';
const P2 = '0x2222222222222222222222222222222222222222';
const SEED = 123_456_789_012_345_678_901_234_567_890n;

describe('interpretSeed — dispatch', () => {
  it('refuses an unknown gameType instead of fabricating a result', () => {
    expect(interpretSeed({ seed: SEED, gameType: 99, players: [P1, P2] })).toEqual({
      ok: false,
      reason: 'unknown_game',
    });
  });

  it('refuses a non-VRF game (chess is a skill game)', () => {
    expect(interpretSeed({ seed: SEED, gameType: 3, players: [P1, P2] })).toEqual({
      ok: false,
      reason: 'not_vrf_resolution',
    });
  });

  it('resolves the VRF chance games by their uint8 gameType', () => {
    for (const gameType of [0, 1, 2]) {
      const outcome = interpretSeed({ seed: SEED, gameType, players: [P1, P2] });
      expect(outcome.ok).toBe(true);
    }
  });

  it('always names one of the two players as the winner', () => {
    for (const gameType of [0, 1, 2]) {
      const outcome = interpretSeed({ seed: SEED, gameType, players: [P1, P2] });
      if (!outcome.ok) throw new Error('expected ok');
      expect([P1, P2]).toContain(outcome.result.winnerId);
      expect(outcome.result.isTie).toBe(false);
    }
  });
});

// GOLDEN — replace only with a deliberate, reviewed change to a resolver.
describe('interpretSeed — golden outcomes', () => {
  it('coin-flip (gameType 0) for the fixed seed', () => {
    const outcome = interpretSeed({ seed: SEED, gameType: 0, players: [P1, P2] });
    expect(outcome).toEqual({
      ok: true,
      result: {
        winnerId: '0x1111111111111111111111111111111111111111',
        loserId: '0x2222222222222222222222222222222222222222',
        winnerDisplay: 'CARA',
        loserDisplay: 'CRUZ',
        isTie: false,
      },
    });
  });

  it('dice (gameType 1) for the fixed seed', () => {
    const outcome = interpretSeed({ seed: SEED, gameType: 1, players: [P1, P2] });
    expect(outcome).toEqual({
      ok: true,
      result: {
        winnerId: '0x2222222222222222222222222222222222222222',
        loserId: '0x1111111111111111111111111111111111111111',
        winnerDisplay: '2',
        loserDisplay: '1',
        isTie: false,
      },
    });
  });

  it('higher-lower (gameType 2) for the fixed seed', () => {
    const outcome = interpretSeed({ seed: SEED, gameType: 2, players: [P1, P2] });
    expect(outcome).toEqual({
      ok: true,
      result: {
        winnerId: '0x1111111111111111111111111111111111111111',
        loserId: '0x2222222222222222222222222222222222222222',
        winnerDisplay: '29',
        loserDisplay: '19',
        isTie: false,
      },
    });
  });
});
