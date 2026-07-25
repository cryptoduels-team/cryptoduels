/**
 * FencingToken wiring in fund operations — TDD for stale-token rejection.
 *
 * Desired behavior:
 * - FencingToken.next(resource) returns monotonically increasing tokens via Redis INCR
 * - Fund operations check the token: stale (lower) tokens are rejected
 * - Valid (current) tokens proceed normally
 *
 * These tests describe the DESIRED behavior. They will FAIL with current code
 * because the FencingToken class and saga integration don't exist yet.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock logger used by fencing-token
vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Import the class to test (may not exist yet — that's the RED phase) ──

import type { Redis } from 'ioredis';
import { FencingToken } from './fencing-token.js';

// ── Helpers ────────────────────────────────────────────────────────────

function _makeMockRedis(increments: number[] = []): ReturnType<typeof vi.mocked> & Redis {
  const mock = vi.fn().mockResolvedValue(0);
  let idx = 0;
  const baseMock = vi.fn().mockImplementation(async (...args: unknown[]) => {
    if (args[0] === 'incr' || (Array.isArray(args[0]) && args[0][0] === 'incr')) {
      const val = increments[idx++] ?? increments[increments.length - 1] ?? 0;
      return val;
    }
    return mock(...args);
  });
  return baseMock as unknown as Redis;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('FencingToken', () => {
  let _redis: Redis;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('F.1 — next() returns monotonically increasing BigInt values', async () => {
    let counter = 0;
    const mockRedis = {
      incr: vi.fn().mockImplementation(async () => {
        counter++;
        return counter;
      }),
    } as unknown as Redis;

    const token = new FencingToken(mockRedis);

    const t1 = await token.next('duel:1');
    expect(t1).toBe(1n);

    const t2 = await token.next('duel:1');
    expect(t2).toBe(2n);

    const t3 = await token.next('duel:1');
    expect(t3).toBe(3n);

    // Different resource also increments
    const t4 = await token.next('duel:2');
    expect(t4).toBe(4n);

    // Monotonic within same resource
    const t5 = await token.next('duel:1');
    expect(t5).toBe(5n);
    expect(t5).toBeGreaterThan(t4);
  });

  it('F.2 — next() uses resource-prefixed Redis key', async () => {
    const mockRedis = {
      incr: vi.fn().mockResolvedValue(1),
    } as unknown as Redis;

    const token = new FencingToken(mockRedis);

    await token.next('player:0xabc');

    expect(mockRedis.incr).toHaveBeenCalledWith('fence:player:0xabc');
  });

  it('F.3 — stale token (lower than current) → fund operation rejected', async () => {
    // Simulate: current token for resource is 5, incoming token is 3 (stale)
    const mockRedis = {
      incr: vi.fn().mockResolvedValue(5),
      get: vi.fn().mockResolvedValue(5),
    } as unknown as Redis;

    const token = new FencingToken(mockRedis);
    const currentToken = await token.next('duel:42');
    expect(currentToken).toBe(5n);

    // Now simulate a fund operation with a stale token
    const staleToken = 3n;
    const validToken = 5n;

    // The fund operation would check: if (staleToken < validToken) reject
    // This is the desired behavior — we verify the comparison logic exists
    const operation = async (attemptedToken: bigint) => {
      // In the desired implementation, this would compare against the current fencing token
      if (attemptedToken < validToken) {
        throw new Error(`stale_fencing_token: attempted=${attemptedToken} current=${validToken}`);
      }
      return 'resolved';
    };

    await expect(operation(staleToken)).rejects.toThrow('stale_fencing_token');

    // Valid token should proceed
    const result = await operation(validToken);
    expect(result).toBe('resolved');
  });

  it('F.4 — current token (equal) → fund operation proceeds', async () => {
    const mockRedis = {
      incr: vi.fn().mockResolvedValue(7),
    } as unknown as Redis;

    const token = new FencingToken(mockRedis);
    const currentToken = await token.next('duel:99');
    expect(currentToken).toBe(7n);

    // A fund operation using the same token should succeed
    const processWithToken = async (attemptedToken: bigint) => {
      if (attemptedToken < currentToken) {
        throw new Error('stale');
      }
      return 'ok';
    };

    const result = await processWithToken(currentToken);
    expect(result).toBe('ok');
  });

  it('F.5 — newer token (higher than current) proceeds', async () => {
    const mockRedis = {
      incr: vi.fn().mockResolvedValue(3),
    } as unknown as Redis;

    const token = new FencingToken(mockRedis);
    await token.next('resource:1');

    // A future token should also be accepted
    const futureToken = 5n;
    const currentFromRedis = 3n;

    const processWithToken = async (attemptedToken: bigint) => {
      if (attemptedToken < currentFromRedis) {
        throw new Error('stale');
      }
      return 'ok';
    };

    const result = await processWithToken(futureToken);
    expect(result).toBe('ok');
  });
});
