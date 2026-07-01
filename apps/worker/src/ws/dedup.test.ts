/**
 * WS correlationId dedup tests.
 *
 * Verifies that duplicate WS messages (same playerId + correlationId)
 * are detected and rejected, while distinct messages pass through.
 *
 * @see idempotency-patterns SKILL.md §WebSocket Message Dedup
 */

import type { Redis } from 'ioredis';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isDuplicateWsMessage } from './dedup.js';

function createMockRedis(): Redis {
  const store = new Map<string, string>();
  return {
    set: vi.fn(async (key: string, value: string, ...args: unknown[]) => {
      const hasKey = store.has(key);
      // Simulate SET NX behavior
      if (args.includes('NX') && hasKey) return null;
      store.set(key, value);
      return 'OK';
    }),
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    del: vi.fn(async (key: string) => {
      store.delete(key);
      return 1;
    }),
  } as unknown as Redis;
}

describe('isDuplicateWsMessage', () => {
  let redis: Redis;

  beforeEach(() => {
    redis = createMockRedis();
  });

  it('returns false for first message with a correlationId', async () => {
    const result = await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    expect(result).toBe(false);
  });

  it('returns true for duplicate message (same playerId + correlationId)', async () => {
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    const result = await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    expect(result).toBe(true);
  });

  it('returns false for different correlationIds from same player', async () => {
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    const result = await isDuplicateWsMessage(redis, 'player-1', 'corr-def');
    expect(result).toBe(false);
  });

  it('returns false for same correlationId from different players', async () => {
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    const result = await isDuplicateWsMessage(redis, 'player-2', 'corr-abc');
    expect(result).toBe(false);
  });

  it('uses SET NX EX (atomic claim) with correct TTL', async () => {
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    expect(redis.set).toHaveBeenCalledWith(
      'ws:dedup:player-1:corr-abc',
      '1',
      'EX',
      300,
      'NX',
    );
  });
});
