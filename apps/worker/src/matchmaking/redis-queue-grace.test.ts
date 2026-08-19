/**
 * Redis grace period tests — TTL-based position preservation on disconnect.
 *
 * When a player disconnects, their queue position is saved in a grace key
 * (mm:grace:{address}) with a 15s TTL. On reconnect within that window,
 * the original FIFO position (joinedAt score) is restored.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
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
    redis = createMockRedis() as unknown as Redis;
    // flushdb clears both the native and Lua-eval data stores in mock-redis-store.
    // queue.clear() (scan+del) only clears the native store; mock-redis-store's
    // atomic commands share an in-process store across instances, so
    // flushdb is required to prevent state leak from Lua-written keys.
    await redis.flushdb();
    queue = new RedisMatchmakingQueue(redis);
  });

  afterEach(() => {
    vi.useRealTimers();
    redis.disconnect();
  });

  it('C2.1: removePlayer(disconnect=true) saves grace entry with TTL', async () => {
    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(await queue.isInQueue(PLAYER_A)).toBe(true);

    await queue.removePlayer(PLAYER_A, true);

    // Grace key should exist with player data
    const graceRaw = await redis.get(`cryptoduels:mm:grace:${PLAYER_A}`);
    expect(graceRaw).not.toBeNull();

    // biome-ignore lint/style/noNonNullAssertion: test — graceRaw verified non-null above
    const grace = JSON.parse(graceRaw!);
    expect(grace.tierId).toBe(TIER_1);
    expect(grace.gameType).toBe(COIN_FLIP);
    expect(typeof grace.joinedAt).toBe('number');

    // TTL should be set
    const ttl = await redis.ttl(`cryptoduels:mm:grace:${PLAYER_A}`);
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
    const graceRaw = await redis.get(`cryptoduels:mm:grace:${PLAYER_A}`);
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
    await redis.del(`cryptoduels:mm:grace:${PLAYER_A}`);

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

    const graceRaw = await redis.get(`cryptoduels:mm:grace:${PLAYER_A}`);
    expect(graceRaw).toBeNull();

    expect(await queue.isInQueue(PLAYER_A)).toBe(false);
  });

  // ── Finding C RED tests ────────────────────────────────────────────────
  //
  // Bug (redis-queue.ts:88): redis.del(GRACE_KEY(addr)) runs UNCONDITIONALLY
  // before the tier+gameType match check at line 91. When a player disconnects
  // from tier=1, then mistakenly joins tier=2, the grace key is permanently
  // deleted even though it should be preserved for the eventual correct rejoin.
  //
  // CONFLICT NOTE: C2.5 below asserts `graceRaw).toBeNull()` after a mismatch
  // — that reflects the current BUGGY behavior. When Finding C is fixed, C2.5
  // must be updated to expect `toBeNull()` ONLY after the player's final
  // mismatch join (or removed and replaced by the new test). The orchestrator
  // must flip C2.5 as part of the fix PR.

  // RED: current code deletes the grace key on mismatch; this test expects it
  // to be preserved so a subsequent correct rejoin can still restore FIFO position.
  it('C2.6 (RED): preserves grace key when player joins different tier than grace context', async () => {
    const baseTime = 1000000;
    vi.setSystemTime(baseTime);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // Disconnect — grace key is created for TIER_1 + COIN_FLIP
    await queue.removePlayer(PLAYER_A, true);

    // Mismatched rejoin: player joins TIER_2 instead of their original TIER_1.
    // The grace key should NOT be deleted because tier/gameType don't match.
    vi.setSystemTime(baseTime + 5000);
    await queue.addPlayer(PLAYER_A, TIER_2, DICE);

    // RED: current code deletes the grace key unconditionally at line 88,
    // so this assertion fails. After the fix, the grace key should still exist.
    const graceRaw = await redis.get(`cryptoduels:mm:grace:${PLAYER_A}`);
    expect(graceRaw).not.toBeNull();
  });

  // RED (cascading from C2.6): when a player does a mismatch rejoin, the grace key
  // is deleted by the bug. A subsequent CORRECT rejoin to the original tier cannot
  // restore the FIFO position because the key is already gone.
  //
  // Scenario:
  //   - PLAYER_A joins tier=1 at T=0 (PLAYER_B joins at T=1000)
  //   - PLAYER_A disconnects (grace key for tier=1 saved)
  //   - PLAYER_A mistakenly joins tier=2 at T=5000 (bug: grace key deleted here)
  //   - PLAYER_A corrects and joins tier=1 at T=8000 (no grace key → new joinedAt)
  //   - PLAYER_B now has a lower joinedAt and matches first (FIFO lost)
  //
  // After the fix: the mismatch at tier=2 does NOT delete the grace key, so
  // the correct rejoin at tier=1 restores the original FIFO position.
  it('C2.7 (RED): FIFO position is lost when correct rejoin follows a mismatch rejoin', async () => {
    const baseTime = 1000000;
    vi.setSystemTime(baseTime);

    await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    vi.setSystemTime(baseTime + 1000);
    await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    // PLAYER_A disconnects — grace key saved for tier=1
    await queue.removePlayer(PLAYER_A, true);

    // PLAYER_A mistakenly joins tier=2 — bug deletes the grace key unconditionally
    vi.setSystemTime(baseTime + 5000);
    await queue.addPlayer(PLAYER_A, TIER_2, DICE);
    // Remove from tier=2 (player realises the mistake)
    await queue.removePlayer(PLAYER_A, false);

    // PLAYER_A now correctly joins tier=1 — grace key is gone (bugged behavior)
    vi.setSystemTime(baseTime + 8000);
    const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
    expect(result.success).toBe(true);

    // RED: because the grace key was deleted during the mismatch rejoin,
    // PLAYER_A gets joinedAt=baseTime+8000 instead of baseTime.
    // PLAYER_B (joinedAt=baseTime+1000) should then match FIRST — FIFO is broken.
    //
    // After the fix: the mismatch does NOT delete the grace key, the correct
    // rejoin restores joinedAt=baseTime, and PLAYER_A matches first.
    const match = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
    //
    // Desired post-fix behavior: PLAYER_A matches first (original FIFO preserved).
    // Current buggy behavior: PLAYER_B matches first (PLAYER_A lost their position).
    expect(match?.player1).toBe(PLAYER_A);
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

    // Grace key is preserved on mismatch — available for a subsequent correct rejoin
    const graceRaw = await redis.get(`cryptoduels:mm:grace:${PLAYER_A}`);
    expect(graceRaw).not.toBeNull();

    // Player is in the new queue, not the old one
    expect(await queue.queueDepth(TIER_2, DICE)).toBe(1);
    expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });
});
