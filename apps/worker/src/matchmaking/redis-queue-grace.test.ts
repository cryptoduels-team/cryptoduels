/**
 * Redis grace period tests — TTL-based position preservation on disconnect.
 *
 * When a player disconnects, their queue position is saved in a grace key
 * (mm:grace:{address}) with a 15s TTL. On reconnect within that window,
 * the original FIFO position (joinedAt score) is restored.
 */

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RedisMatchmakingQueue } from './redis-queue.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Player addresses (same pattern as redis-queue.test.ts)
const PLAYER_A = '0xaaa' as `0x${string}`;
const PLAYER_B = '0xbbb' as `0x${string}`;

// Queue config
const TIER_1 = 1;
const TIER_2 = 2;
const COIN_FLIP = 0;
const DICE = 1;

describe('RedisMatchmakingQueue — grace period', () => {
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  beforeEach(async () => {
    vi.useFakeTimers();
    redis = new RedisMock() as unknown as Redis;
    queue = new RedisMatchmakingQueue(redis);
    await queue.clear();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await redis.disconnect?.();
  });

  it('C2.1: removePlayer(disconnect=true) saves grace entry with TTL', async () => {
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    await queue.removePlayer(PLAYER_A, true);

    // Grace key should exist with player data
    const graceRaw = await redis.get(`mm:grace:${PLAYER_A}`);
    expect(graceRaw).not.toBeNull();

    // biome-ignore lint/style/noNonNullAssertion: test — graceRaw verified non-null above
    const grace = JSON.parse(graceRaw!);
    expect(grace.tierId).toBe(TIER_1);
    expect(grace.gameType).toBe(COIN_FLIP);
    expect(typeof grace.joinedAt).toBe('number');

    // TTL should be set
    const ttl = await redis.ttl(`mm:grace:${PLAYER_A}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(15);

    // Player is NOT in queue (isInQueue only checks sorted set), but IS in grace period
    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
    expect(await queue.isInGracePeriod(PLAYER_A)).toBe(true);

    // Queue depth should be 0 (removed from sorted set)
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });

  it('C2.2: addPlayer during grace period restores original FIFO position', async () => {
    const baseTime = 1000000;
    vi.setSystemTime(baseTime);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    vi.setSystemTime(baseTime + 1000);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    // Disconnect player A
    await queue.removePlayer(PLAYER_A, true);

    // Reconnect within grace period — should restore original joinedAt
    vi.setSystemTime(baseTime + 5000);
    const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(result.success).toBe(true);

    // Grace key should be deleted after restore
    const graceRaw = await redis.get(`mm:grace:${PLAYER_A}`);
    expect(graceRaw).toBeNull();

    // Match — PLAYER_A should come first (lower joinedAt = earlier FIFO position)
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player1).toBe(PLAYER_A);
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player2).toBe(PLAYER_B);
  });

  it('C2.3: addPlayer AFTER grace expires creates new position', async () => {
    const baseTime = 1000000;
    vi.setSystemTime(baseTime);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    vi.setSystemTime(baseTime + 1000);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    // Disconnect player A
    await queue.removePlayer(PLAYER_A, true);

    // Advance past grace period (15s) — simulate TTL expiry
    vi.setSystemTime(baseTime + 20000);
    await redis.del(`mm:grace:${PLAYER_A}`);

    // Re-add — no grace, so fresh joinedAt = baseTime + 20000
    const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(result.success).toBe(true);

    // Match — PLAYER_B first (joinedAt=baseTime+1000 < baseTime+20000)
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player1).toBe(PLAYER_B);
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    expect(match!.player2).toBe(PLAYER_A);
  });

  it('C2.4: removePlayer(disconnect=false) does NOT create grace entry', async () => {
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Voluntary leave — no grace period
    await queue.removePlayer(PLAYER_A, false);

    const graceRaw = await redis.get(`mm:grace:${PLAYER_A}`);
    expect(graceRaw).toBeNull();

    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
  });

  it('C2.5: addPlayer with DIFFERENT tier/gameType during grace ignores grace', async () => {
    const baseTime = 1000000;
    vi.setSystemTime(baseTime);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Disconnect
    await queue.removePlayer(PLAYER_A, true);

    // Reconnect with different tier+gameType — grace should be ignored
    vi.setSystemTime(baseTime + 5000);
    const result = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
    expect(result.success).toBe(true);

    // Grace key should be cleaned up
    const graceRaw = await redis.get(`mm:grace:${PLAYER_A}`);
    expect(graceRaw).toBeNull();

    // Player is in the new queue, not the old one
    expect(await queue.queueDepth(TIER_2, DICE)).toBe(1);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });
});
