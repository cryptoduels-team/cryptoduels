import { describe, expect, it } from 'vitest';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';

describe('buildDuelUrl', () => {
  it('produces a deterministic URL given the random key as input', () => {
    const url = buildDuelUrl({
      gameId: 0,
      tierId: 1,
      duelId: 'duel-abc-123',
      randomKeyHex: 'aabbccddeeff0011',
    });

    expect(url).toBe('/duel?game=0&tier=1&duelId=duel-abc-123&k=aabbccddeeff0011');
  });

  it('encodes special characters in duelId so the query string stays valid', () => {
    const url = buildDuelUrl({
      gameId: 4, // PONG — last value in the GameType union
      tierId: 2,
      duelId: 'duel id with spaces&extra',
      randomKeyHex: 'feedbeefcafe0042',
    });

    expect(url).toBe(
      '/duel?game=4&tier=2&duelId=duel+id+with+spaces%26extra&k=feedbeefcafe0042',
    );
  });

  it('preserves a tierId of 0 (lobby tier) instead of falling back', () => {
    const url = buildDuelUrl({
      gameId: 1,
      tierId: 0,
      duelId: 'd',
      randomKeyHex: '0000000000000000',
    });

    expect(url).toBe('/duel?game=1&tier=0&duelId=d&k=0000000000000000');
  });

  it('rejects an empty duelId — that would produce an unroutable URL', () => {
    expect(() =>
      buildDuelUrl({ gameId: 0, tierId: 1, duelId: '', randomKeyHex: 'aabbccddeeff0011' }),
    ).toThrow(/duelId/);
  });

  it('rejects a randomKeyHex that is not 16 hex chars (anti-CSRF guard)', () => {
    expect(() =>
      buildDuelUrl({ gameId: 0, tierId: 1, duelId: 'd', randomKeyHex: 'short' }),
    ).toThrow(/randomKeyHex/);

    expect(() =>
      buildDuelUrl({ gameId: 0, tierId: 1, duelId: 'd', randomKeyHex: 'ZZZZZZZZZZZZZZZZ' }),
    ).toThrow(/randomKeyHex/);
  });
});

describe('generateRandomKeyHex', () => {
  it('returns 16 hex chars (8 bytes) by default', () => {
    const key = generateRandomKeyHex();

    expect(key).toMatch(/^[0-9a-f]{16}$/);
  });

  it('produces distinct keys across calls (entropy sanity check)', () => {
    const keys = new Set(Array.from({ length: 100 }, () => generateRandomKeyHex()));

    // 100 calls should give ~100 distinct keys; allow a margin but reject obvious determinism
    expect(keys.size).toBeGreaterThan(95);
  });
});
