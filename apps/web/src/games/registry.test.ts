import {
  ArrowsDownUpIcon,
  CoinVerticalIcon,
  DiceFiveIcon,
  HandPeaceIcon,
} from '@phosphor-icons/react/dist/ssr';
import { describe, expect, it } from 'vitest';
import { coinFlipPlugin } from '@/games/coin-flip/config';
import { rockPaperScissorsPlugin } from '@/games/rock-paper-scissors/config';
import { GAME_ICONS, getGame, getGameIcon, ROCK_PAPER_SCISSORS_GAME_ID } from './registry';

describe('getGame', () => {
  it('getGame(0) returns coinFlipPlugin', () => {
    const game = getGame(0);
    expect(game).toBe(coinFlipPlugin);
    expect(game!.id).toBe(0);
    expect(game!.name).toBeTypeOf('string');
    expect(game!.name.length).toBeGreaterThan(0);
    expect(game!.resolutionMode).toBe('vrf');
  });

  it('getGame(99) returns undefined', () => {
    expect(getGame(99)).toBeUndefined();
  });

  it('getGame(-1) returns undefined', () => {
    expect(getGame(-1)).toBeUndefined();
  });

  it(`getGame(${ROCK_PAPER_SCISSORS_GAME_ID}) returns rockPaperScissorsPlugin`, () => {
    const game = getGame(ROCK_PAPER_SCISSORS_GAME_ID);
    expect(game).toBe(rockPaperScissorsPlugin);
    expect(game!.id).toBe(ROCK_PAPER_SCISSORS_GAME_ID);
    expect(game!.name).toBeTypeOf('string');
    expect(game!.name.length).toBeGreaterThan(0);
    expect(game!.resolutionMode).toBe('vrf');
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

  it(`getGameIcon(${ROCK_PAPER_SCISSORS_GAME_ID}) returns HandPeace`, () => {
    expect(getGameIcon(ROCK_PAPER_SCISSORS_GAME_ID)).toBe(HandPeaceIcon);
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
