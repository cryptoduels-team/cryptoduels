import { describe, expect, it } from 'vitest';
import { expectedScore, K_FACTOR, updateRatings } from './rating-engine.js';

describe('probe2', () => {
  it('shows internals', () => {
    const e = expectedScore(100, 100);
    console.log('K=', K_FACTOR, 'e=', e, 'delta=', Math.round(K_FACTOR * (1 - e)));
    console.log('u=', JSON.stringify(updateRatings(100, 100, 1)));
    expect(true).toBe(true);
  });
});
