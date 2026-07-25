/**
 * Tests for Redis key naming conventions in the matchmaking queue.
 *
 * cs-06: Keys MUST use the prefix cryptoduels:{scope}:{id} per
 * the redis-patterns skill naming convention (§3). Previously keys
 * used a bare `mm:` prefix which doesn't include the project scope.
 */
import { describe, expect, it } from 'vitest';
import {
  DUEL_KEY,
  GRACE_KEY,
  INDUEL_KEY,
  PLAYER_KEY,
  PREFIX,
  QUEUE_KEY,
} from './redis-queue-keys.js';

const ADDR = '0xabc123def456';

describe('redis-queue-keys — naming convention (cs-06)', () => {
  it('uses cryptoduels:mm: prefix instead of bare mm:', () => {
    expect(PREFIX).toBe('cryptoduels:mm');
  });

  it('QUEUE_KEY includes the cryptoduels:mm: prefix', () => {
    const key = QUEUE_KEY(1, 0);
    expect(key).toMatch(/^cryptoduels:mm:queue:/);
    expect(key).toBe('cryptoduels:mm:queue:1:0');
  });

  it('PLAYER_KEY includes the cryptoduels:mm: prefix', () => {
    const key = PLAYER_KEY(ADDR);
    expect(key).toMatch(/^cryptoduels:mm:player:/);
    expect(key).toBe(`cryptoduels:mm:player:${ADDR}`);
  });

  it('DUEL_KEY includes the cryptoduels:mm: prefix', () => {
    const key = DUEL_KEY(ADDR);
    expect(key).toMatch(/^cryptoduels:mm:duel:/);
    expect(key).toBe(`cryptoduels:mm:duel:${ADDR}`);
  });

  it('GRACE_KEY includes the cryptoduels:mm: prefix', () => {
    const key = GRACE_KEY(ADDR);
    expect(key).toMatch(/^cryptoduels:mm:grace:/);
    expect(key).toBe(`cryptoduels:mm:grace:${ADDR}`);
  });

  it('INDUEL_KEY includes the cryptoduels:mm: prefix', () => {
    expect(INDUEL_KEY).toMatch(/^cryptoduels:mm:induel/);
    expect(INDUEL_KEY).toBe('cryptoduels:mm:induel');
  });
});
