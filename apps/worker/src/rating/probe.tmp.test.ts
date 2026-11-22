import { describe, expect, it } from 'vitest';
import { updateRatings } from './rating-engine.js';

describe('probe', () => {
  it('prints', () => {
    console.log('A 100,100,1 →', JSON.stringify(updateRatings(100, 100, 1)));
    console.log('B 1500,1500,1 →', JSON.stringify(updateRatings(1500, 1500, 1)));
    expect(true).toBe(true);
  });
});
