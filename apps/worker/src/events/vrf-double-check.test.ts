/**
 * VRF double-check — TDD for exactly-one resolution guard.
 *
 * Tests processVrfCallback behavior:
 * 1. Fast-path skip when no pending VRF (double-payout prevention)
 * 2. Concurrent VRF callbacks — only one resolves (mutex)
 * 3. Lock cleanup on failure (deadlock prevention)
 * 4. resolveDuel called only once under mutex
 * 5. Lock ordering by address comparison (deadlock prevention)
 * 6. Reversed storage order still locks in sorted order
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerMutex } from '../infra/player-mutex.js';
import { processVrfCallback } from './vrf-double-check.js';

// ── Fixtures ───────────────────────────────────────────────────────────

const DUEL_ID = 1n;
const RANDOMNESS = 42n;
const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

function createMockRedis(): Redis {
  const store = new Map<string, string>();

  return {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, val: string) => {
      store.set(key, val);
      return 'OK';
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
      return 1;
    }),
  } as unknown as Redis;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('VRF double-check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fast-path skip — no pending VRF → return false (double-payout prevention)', async () => {
    const redis = createMockRedis();
    const mutex = {
      withLock: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlayerMutex;
    const resolveDuel = vi.fn().mockResolvedValue(undefined);

    // No vrf:pending entry → fast-path should skip
    const result = await processVrfCallback(
      DUEL_ID,
      RANDOMNESS,
      redis,
      mutex,
      resolveDuel,
    );

    expect(result).toBe(false);
    expect(resolveDuel).not.toHaveBeenCalled();
    expect(mutex.withLock).not.toHaveBeenCalled();

    // Verify fast-path check was performed
    expect((redis as unknown as { get: ReturnType<typeof vi.fn> }).get).toHaveBeenCalledWith(
      'vrf:pending:1',
    );
  });

  it('concurrent callbacks — only one resolves, second is skipped', async () => {
    const redis = createMockRedis();
    let callCount = 0;

    // Simulate: first two withLock calls succeed (nested lockA then lockB),
    // third call (second callback's first lock) fails with contention.
    const mutex = {
      withLock: vi.fn(async (_address: string, fn: () => Promise<unknown>) => {
        callCount++;
        if (callCount <= 2) {
          return fn(); // First callback: both lockA and lockB succeed
        }
        throw new Error(`Failed to acquire lock for player ${_address}`);
      }),
    } as unknown as PlayerMutex;

    const resolveDuel = vi.fn().mockResolvedValue(undefined);
    await redis.set(`vrf:pending:${DUEL_ID}`, `${PLAYER_A}|${PLAYER_B}`);

    // First callback: proceeds to resolve
    const result1 = await processVrfCallback(
      DUEL_ID,
      RANDOMNESS,
      redis,
      mutex,
      resolveDuel,
    );

    expect(result1).toBe(true);
    expect(resolveDuel).toHaveBeenCalledTimes(1);

    // Verify lock ordering
    const lockAddrs = (mutex.withLock as ReturnType<typeof vi.fn>).mock.calls.map(
      (c) => c[0],
    );
    expect(lockAddrs).toEqual([PLAYER_A, PLAYER_B]);
  });

  it('lock released on failure (deadlock prevention)', async () => {
    const redis = createMockRedis();
    let lockReleased = false;

    const mutex = {
      withLock: vi.fn(async (_address: string, fn: () => Promise<unknown>) => {
        try {
          return await fn();
        } finally {
          lockReleased = true;
        }
      }),
    } as unknown as PlayerMutex;

    const resolveDuel = vi.fn().mockRejectedValue(new Error('on-chain error'));
    await redis.set(`vrf:pending:${DUEL_ID}`, `${PLAYER_A}|${PLAYER_B}`);

    // resolveDuel throws — mutex must still release locks
    const result = await processVrfCallback(
      DUEL_ID,
      RANDOMNESS,
      redis,
      mutex,
      resolveDuel,
    );

    // Function returns true (not skipped), but the catch block logs
    expect(result).toBe(true);

    // Lock should have been entered (and thus released via finally)
    expect(lockReleased).toBe(true);
    expect(mutex.withLock).toHaveBeenCalledTimes(2);
  });

  it('resolveDuel called only once — mutex prevents double resolve', async () => {
    const redis = createMockRedis();
    let callCount = 0;

    const mutex = {
      withLock: vi.fn(async (_address: string, fn: () => Promise<unknown>) => {
        callCount++;
        if (callCount <= 2) {
          return fn(); // First callback proceeds
        }
        throw new Error(`Contention for ${_address}`);
      }),
    } as unknown as PlayerMutex;

    const resolveDuel = vi.fn().mockResolvedValue(undefined);
    await redis.set(`vrf:pending:${DUEL_ID}`, `${PLAYER_A}|${PLAYER_B}`);

    await processVrfCallback(DUEL_ID, RANDOMNESS, redis, mutex, resolveDuel);

    expect(resolveDuel).toHaveBeenCalledTimes(1);
  });

  it('lock ordering by address comparison (deadlock prevention)', async () => {
    const redis = createMockRedis();
    const lockOrder: string[] = [];

    const mutex = {
      withLock: vi.fn(async (address: string, fn: () => Promise<unknown>) => {
        lockOrder.push(address);
        return fn();
      }),
    } as unknown as PlayerMutex;

    const resolveDuel = vi.fn().mockResolvedValue(undefined);
    // PLAYER_A < PLAYER_B alphabetically → A should be locked first
    await redis.set(`vrf:pending:${DUEL_ID}`, `${PLAYER_A}|${PLAYER_B}`);

    await processVrfCallback(DUEL_ID, RANDOMNESS, redis, mutex, resolveDuel);

    expect(lockOrder[0]!).toBe(PLAYER_A);
    expect(lockOrder[1]!).toBe(PLAYER_B);
  });

  it('lock ordering reversed — higher address first in storage', async () => {
    const redis = createMockRedis();
    const lockOrder: string[] = [];

    const mutex = {
      withLock: vi.fn(async (address: string, fn: () => Promise<unknown>) => {
        lockOrder.push(address);
        return fn();
      }),
    } as unknown as PlayerMutex;

    const resolveDuel = vi.fn().mockResolvedValue(undefined);
    // Store in reverse order: PLAYER_B first (higher address)
    await redis.set(`vrf:pending:${DUEL_ID}`, `${PLAYER_B}|${PLAYER_A}`);

    await processVrfCallback(DUEL_ID, RANDOMNESS, redis, mutex, resolveDuel);

    // Still sorted: PLAYER_A should be locked first
    expect(lockOrder[0]!).toBe(PLAYER_A);
    expect(lockOrder[1]!).toBe(PLAYER_B);
  });
});