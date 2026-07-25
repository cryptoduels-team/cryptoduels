/**
 * PlayerMutex unit tests — Redis-backed per-player lock.
 *
 * Verifies: acquire/release lifecycle, lock contention (NX fail),
 * withLock happy path, and withLock contention throw.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A } from '../__tests__/factories/constants.js';
import { logger } from '../logger.js';
import { PlayerMutex } from './player-mutex.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

function makeMockRedis() {
  return {
    set: vi.fn().mockResolvedValue('OK'),
    eval: vi.fn().mockResolvedValue(1),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('PlayerMutex', () => {
  let redis: ReturnType<typeof makeMockRedis>;
  let mutex: PlayerMutex;

  beforeEach(() => {
    redis = makeMockRedis();
    mutex = new PlayerMutex(redis as unknown as import('ioredis').default);
  });

  it('MX.1 — acquire succeeds and release calls Lua eval', async () => {
    const release = await mutex.acquire(PLAYER_A);

    expect(release).toBeTypeOf('function');
    expect(redis.set).toHaveBeenCalledWith(
      `lock:player:${PLAYER_A}`,
      expect.any(String), // UUID token
      'PX',
      10_000,
      'NX',
    );

    // Release should invoke compare-and-delete via Lua
    // biome-ignore lint/style/noNonNullAssertion: test — release verified non-null by prior expect
    await release!();
    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call'),
      1,
      `lock:player:${PLAYER_A}`,
      expect.any(String),
    );
  });

  it('MX.2 — acquire returns null when lock is already held (NX fails)', async () => {
    redis.set.mockResolvedValueOnce(null);

    const release = await mutex.acquire(PLAYER_A);

    expect(release).toBeNull();
  });

  it('MX.3 — withLock executes fn and releases lock', async () => {
    const fn = vi.fn().mockResolvedValue('result');

    const result = await mutex.withLock(PLAYER_A, fn);

    expect(result).toBe('result');
    expect(fn).toHaveBeenCalledOnce();
    // Release was called (Lua eval)
    expect(redis.eval).toHaveBeenCalledTimes(1);
  });

  it('MX.4 — withLock throws when acquire fails (lock contention)', async () => {
    redis.set.mockResolvedValueOnce(null);

    await expect(mutex.withLock(PLAYER_A, async () => 'never')).rejects.toThrow(
      `Failed to acquire lock for player ${PLAYER_A}`,
    );
  });

  // ── M6: Mutex custom TTL ──────────────────────────────────────────────

  describe('M6: Mutex custom TTL', () => {
    it('M6.1 — constructor with custom TTL passes correct PX value to Redis SET', async () => {
      const customRedis = makeMockRedis();
      const customMutex = new PlayerMutex(
        customRedis as unknown as import('ioredis').default,
        5_000,
      );

      await customMutex.acquire(PLAYER_A);

      expect(customRedis.set).toHaveBeenCalledWith(
        `lock:player:${PLAYER_A}`,
        expect.any(String),
        'PX',
        5_000,
        'NX',
      );
    });

    it('M6.2 — default TTL is 10000ms', async () => {
      // Default mutex (no custom TTL)
      await mutex.acquire(PLAYER_A);

      expect(redis.set).toHaveBeenCalledWith(
        `lock:player:${PLAYER_A}`,
        expect.any(String),
        'PX',
        10_000,
        'NX',
      );
    });
  });

  describe('withLock edge cases', () => {
    it('C4.1 — withLock releases lock when fn() throws Error', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('boom'));

      await expect(mutex.withLock(PLAYER_A, fn)).rejects.toThrow('boom');

      // Release was still called (Lua eval) despite fn throwing
      expect(redis.eval).toHaveBeenCalledTimes(1);
    });

    it('C4.2 — withLock propagates the original error from fn()', async () => {
      const originalError = new Error('original-fn-error');
      const fn = vi.fn().mockRejectedValue(originalError);

      const caught = await mutex.withLock(PLAYER_A, fn).catch((e: unknown) => e);

      expect(caught).toBe(originalError);
    });

    it('C4.3 — withLock handles release() failure gracefully', async () => {
      const fn = vi.fn().mockResolvedValue('success-value');
      // acquire succeeds (set returns 'OK' — default mock)
      // release fails (eval rejects)
      redis.eval.mockRejectedValueOnce(new Error('Redis connection lost'));

      const result = await mutex.withLock(PLAYER_A, fn);

      expect(result).toBe('success-value');
      expect(logger.error).toHaveBeenCalledWith('mutex:release_failed', {
        address: PLAYER_A,
        error: 'Redis connection lost',
      });
    });

    it('C4.4 — withLock releases lock even when fn() throws AND release() fails', async () => {
      const originalError = new Error('fn-exploded');
      const fn = vi.fn().mockRejectedValue(originalError);
      // release also fails
      redis.eval.mockRejectedValueOnce(new Error('Redis down'));

      const caught = await mutex.withLock(PLAYER_A, fn).catch((e: unknown) => e);

      // Original fn error propagates, NOT the release error
      expect(caught).toBe(originalError);
      // Release failure was logged
      expect(logger.error).toHaveBeenCalledWith('mutex:release_failed', {
        address: PLAYER_A,
        error: 'Redis down',
      });
    });
  });
});
