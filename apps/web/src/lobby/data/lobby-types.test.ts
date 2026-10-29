import { GAME_META } from '@cryptoduels/shared/constants/games';
import { describe, expect, it } from 'vitest';
import { MOCK_GAMES, MOCK_TIERS } from './lobby-types';

describe('MOCK_GAMES', () => {
  const gameMetaValues = Object.values(GAME_META);

  it('covers every PLAYABLE game (retired ones stay out of lobby data)', () => {
    const playableCount = gameMetaValues.filter((game) => !game.retired).length;
    expect(MOCK_GAMES).toHaveLength(playableCount);
  });

  it('each game has required fields derived from GAME_META', () => {
    for (const game of MOCK_GAMES) {
      expect(game).toHaveProperty('id');
      expect(game).toHaveProperty('name');
      expect(game).toHaveProperty('description');
      expect(game).toHaveProperty('iconName');
      expect(game).toHaveProperty('duration');
      expect(typeof game.name).toBe('string');
      expect(game.name.length).toBeGreaterThan(0);
    }
  });
});

describe('MOCK_TIERS', () => {
  it('fee matches the formula: amount * 2 * feeBps / 10000', () => {
    for (const tier of MOCK_TIERS) {
      const amount = parseFloat(tier.amount);
      const expectedFee = (amount * 2 * tier.feeBps) / 10000;
      // Compare with tolerance for floating point
      expect(parseFloat(tier.fee)).toBeCloseTo(expectedFee, 2);
    }
  });

  it('prizePool equals amount * 2 - fee for each tier', () => {
    for (const tier of MOCK_TIERS) {
      const amount = parseFloat(tier.amount);
      const fee = parseFloat(tier.fee);
      const expectedPrize = amount * 2 - fee;
      expect(parseFloat(tier.prizePool)).toBeCloseTo(expectedPrize, 2);
    }
  });
});
