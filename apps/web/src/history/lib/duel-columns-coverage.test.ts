import { describe, expect, it } from 'vitest';
import { GAME_ICON_COVERAGE, GAME_ID_LIST } from './duel-columns-coverage';

/**
 * Sentinel: every `GameId` from `history/data/types.ts` MUST have an icon
 * mapping in `duel-columns.tsx`. If a new game type is added without
 * updating the icon map, the user sees the fallback `Question` icon — a
 * visual regression that escapes type checking.
 *
 * Pattern mirrors `RegistryIconCoverage` from the P4.3 grade-up (engram #1076).
 */
describe('Duel columns — game icon coverage', () => {
  it('COV-1: every GameId has an icon mapped', () => {
    for (const id of GAME_ID_LIST) {
      expect(GAME_ICON_COVERAGE[id]).toBe(true);
    }
  });

  it('COV-2: GAME_ID_LIST is non-empty (catches type drift)', () => {
    expect(GAME_ID_LIST.length).toBeGreaterThan(0);
  });
});
