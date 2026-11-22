import { describe, expect, it } from 'vitest';
import { updateRatings } from './rating-engine.js';

describe('probe4', () => {
  it('raw math', () => {
    console.log('v1=', JSON.stringify(updateRatings(100, 100, 1)));
    console.log('v2=', JSON.stringify(updateRatings(100, 100, 1)));
    console.log('v3=', JSON.stringify(updateRatings(200, 100, 1)));
    console.log('v4=', JSON.stringify(updateRatings(100, 200, 1)));
    console.log('v5=', JSON.stringify(updateRatings(1100, 100, 1)));
    expect(true).toBe(true);
  });
});
