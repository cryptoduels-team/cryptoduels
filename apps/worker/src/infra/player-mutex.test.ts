/**
 * PlayerMutex unit tests — Redis-backed per-player lock.
 *
 * Verifies: acquire/release lifecycle, lock contention (NX fail),
 * withLock happy path, and withLock contention throw.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PlayerMutex } from './player-mutex.js';
import { PLAYER_A } from '../__tests__/factories/constants.js';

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
    mutex = new PlayerMutex(redis as any);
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

    await expect(
      mutex.withLock(PLAYER_A, async () => 'never'),
    ).rejects.toThrow(`Failed to acquire lock for player ${PLAYER_A}`);
  });
});
