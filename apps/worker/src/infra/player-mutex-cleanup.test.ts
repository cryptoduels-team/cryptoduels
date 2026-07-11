/**
 * PlayerMutex cleanup on disconnect — TDD for Map cleanup.
 *
 * Desired behavior:
 * - When a player disconnects, their mutex entry is removed from playerMutexes Map
 * - Prevents unbounded Map growth (memory leak)
 * - Reconnect creates a fresh mutex entry
 *
 * The current PlayerMutex has no disconnect/cleanup method.
 * These tests describe the desired cleanup behavior.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, PLAYER_C } from '../__tests__/factories/constants.js';
import { PlayerMutex } from './player-mutex.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

// ── Helpers ────────────────────────────────────────────────────────────

function makeMockRedis() {
  return {
    set: vi.fn().mockResolvedValue('OK'),
    eval: vi.fn().mockResolvedValue(1),
    del: vi.fn().mockResolvedValue(1),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('PlayerMutex cleanup on disconnect', () => {
  let redis: ReturnType<typeof makeMockRedis>;
  let mutex: PlayerMutex;

  beforeEach(() => {
    redis = makeMockRedis();
    mutex = new PlayerMutex(redis as unknown as import('ioredis').default);
    vi.clearAllMocks();
  });

  it('MC.1 — cleanup() method exists and removes lock on disconnect', async () => {
    // Acquire a lock for player A
    const release = await mutex.acquire(PLAYER_A);
    expect(release).not.toBeNull();

    // cleanup() should exist and call redis.del to remove the lock
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_A);

    // Redis DEL should have been called to remove the lock key
    expect(redis.del).toHaveBeenCalledWith(`lock:player:${PLAYER_A}`);
  });

  it('MC.2 — multiple players disconnect → all entries cleaned up', async () => {
    const releaseA = await mutex.acquire(PLAYER_A);
    const releaseB = await mutex.acquire(PLAYER_B);
    expect(releaseA).not.toBeNull();
    expect(releaseB).not.toBeNull();

    // Disconnect both
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_A);
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_B);

    // Both locks should have been deleted from Redis
    expect(redis.del).toHaveBeenCalledTimes(2);
    expect(redis.del).toHaveBeenCalledWith(`lock:player:${PLAYER_A}`);
    expect(redis.del).toHaveBeenCalledWith(`lock:player:${PLAYER_B}`);
  });

  it('MC.3 — player reconnect creates new mutex entry after cleanup', async () => {
    // First session: acquire, cleanup (disconnect), then reconnect
    const release1 = await mutex.acquire(PLAYER_A);
    expect(release1).not.toBeNull();

    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_A);

    // Reconnect: acquire again — should succeed with a fresh lock
    const release2 = await mutex.acquire(PLAYER_A);
    expect(release2).not.toBeNull();

    // Release should still work
    // biome-ignore lint/style/noNonNullAssertion: verified non-null above
    await release2!();
    expect(redis.eval).toHaveBeenCalledTimes(1);
  });

  it('MC.4 — disconnect non-existent player is no-op (no error)', async () => {
    // Disconnect a player who never connected — should not throw
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await expect(mutex.cleanup(PLAYER_C)).resolves.toBeUndefined();
  });

  it('MC.5 — cleanup is idempotent (calling twice is safe)', async () => {
    const release = await mutex.acquire(PLAYER_A);
    expect(release).not.toBeNull();

    // Disconnect twice — should not throw
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_A);
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await expect(mutex.cleanup(PLAYER_A)).resolves.toBeUndefined();
  });

  it('MC.6 — disconnect does not affect other players locks', async () => {
    const releaseA = await mutex.acquire(PLAYER_A);
    const releaseB = await mutex.acquire(PLAYER_B);
    expect(releaseA).not.toBeNull();
    expect(releaseB).not.toBeNull();

    // Disconnect A only
    // @ts-expect-error cleanup() doesn't exist yet — RED phase
    await mutex.cleanup(PLAYER_A);

    // B's lock should still be valid — only A's del was called
    expect(redis.del).toHaveBeenCalledTimes(1);
    expect(redis.del).toHaveBeenCalledWith(`lock:player:${PLAYER_A}`);

    // B's release should still work
    // biome-ignore lint/style/noNonNullAssertion: verified non-null above
    await releaseB!();
    expect(redis.eval).toHaveBeenCalledTimes(1); // only B's release
  });
});
