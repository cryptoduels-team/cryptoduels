import { ArrowsDownUpIcon, CoinVerticalIcon, DiceFiveIcon } from '@phosphor-icons/react/dist/ssr';
import { describe, expect, it } from 'vitest';
import { coinFlipPlugin } from '@/games/coin-flip/config';
import { GAME_ICONS, getGame, getGameIcon } from './registry';

describe('getGame', () => {
  it('getGame(0) returns coinFlipPlugin', () => {
    const game = getGame(0);
    expect(game).toBeDefined();
    expect(game).toBe(coinFlipPlugin);
    // biome-ignore lint/style/noNonNullAssertion: test — game verified defined by expect above
    expect(game!.id).toBe(0);
    // biome-ignore lint/style/noNonNullAssertion: test — game verified defined by expect above
    expect(game!.name).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: test — game verified defined by expect above
    expect(game!.resolutionMode).toBe('vrf');
  });

  it('getGame(99) returns undefined', () => {
    expect(getGame(99)).toBeUndefined();
  });

  it('getGame(-1) returns undefined', () => {
    expect(getGame(-1)).toBeUndefined();
  });
});

describe('getGameIcon', () => {
  it('getGameIcon(0) returns CoinVertical', () => {
    expect(getGameIcon(0)).toBe(CoinVerticalIcon);
  });

  it('getGameIcon(1) returns DiceFive', () => {
    expect(getGameIcon(1)).toBe(DiceFiveIcon);
  });

  it('getGameIcon(2) returns ArrowsDownUp', () => {
    expect(getGameIcon(2)).toBe(ArrowsDownUpIcon);
  });

  it('getGameIcon(99) returns fallback icon (CoinVertical)', () => {
    expect(getGameIcon(99)).toBe(CoinVerticalIcon);
  });
});

describe('registry immutability', () => {
  it('GAME_ICONS is frozen (cannot add/modify at runtime)', () => {
    expect(Object.isFrozen(GAME_ICONS)).toBe(true);

    // Attempting to modify should silently fail (frozen) or throw in strict mode
    expect(() => {
      (GAME_ICONS as Record<number, unknown>)[99] = CoinVerticalIcon;
    }).toThrow();
  });
});
