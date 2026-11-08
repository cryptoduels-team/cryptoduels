import { describe, expect, it } from 'vitest';

import { drawSeedKey } from './duel-draw-seed-key.js';

describe('drawSeedKey', () => {
  it('keeps the record inside the cryptoDuels namespace so a SCAN can audit it', () => {
    // The literal is the point of this test: `getRedisClient` configures no `keyPrefix`, so a
    // key that does not start with `cryptoduels:` is invisible to `SCAN cryptoduels:*`.
    expect(drawSeedKey('42')).toBe('cryptoduels:draw-seed:pending:42');
  });
});
