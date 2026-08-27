/**
 * RedisMatchmakingQueue tests — mirrors queue.test.ts but backed by mock-redis-store.
 *
 * Uses real Lua scripts (ATOMIC_ADD_PLAYER_LUA + atomic-pair.lua) via
 * createMockRedis atomic command implementations.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis, type MockRedis } from '../testing/mock-redis-store.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

// Stub the logger to silence output during tests
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('RedisMatchmakingQueue', () => {
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = createMockRedis() as unknown as Redis;
    queue = new RedisMatchmakingQueue(redis);
    await queue.clear();
  });

  afterEach(() => {
    redis.disconnect();
  });

  describe('addPlayer', () => {
    it('adds a player to the queue and returns position', async () => {
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.position).toBe(1);
      }
    });

    it('rejects player already in queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      // Same tier+gameType — ZSCORE catches duplicate in THIS queue
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('rejects player in active duel', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_DUEL');
      }
    });

    it('tracks total waiting count', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.getTotalWaiting()).toBe(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from the queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.removePlayer('0xaaa')).toBe(true);
      expect(await queue.isInQueue('0xaaa')).toBe(false);
    });

    it('returns false for player not in queue', async () => {
      expect(await queue.removePlayer('0xnonexistent')).toBe(false);
    });
  });

  describe('tryMatch', () => {
    it('matches first two players in same tier (FIFO)', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);

      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player1).toBe('0xaaa');
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player2).toBe('0xbbb');
    });

    it('returns null when fewer than 2 players', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
    });

    it('preserves the lone player in queue with original score after a failed match attempt', async () => {
      // Direct coverage of the `#pair == 2 then ZADD` branch inside the Lua:
      // the single popped entry must be re-added with its original joinedAt
      // score so FIFO order is preserved across spurious tryMatch calls.
      await queue.addPlayer('0xaaa', 1, 0);
      const beforeScore = await redis.zscore('cryptoduels:mm:queue:1:0', '0xaaa');

      expect(await queue.tryMatch(1, 0)).toBeNull();

      expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(1);
      expect(await redis.zscore('cryptoduels:mm:queue:1:0', '0xaaa')).toBe(beforeScore);
    });

    it('marks matched players as in duel', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      expect(await queue.isInDuel('0xaaa')).toBe(true);
      expect(await queue.isInDuel('0xbbb')).toBe(true);
    });

    it('does not cross-match different tiers', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(2, 0)).toBeNull();
    });

    it('does not cross-match different game types', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 1);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(1, 1)).toBeNull();
    });

    it('keeps PLAYER_KEY + DUEL_KEY consistent with the popped sorted set under post-pop failure (atomicity invariant)', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      expect(await redis.exists('cryptoduels:mm:player:0xaaa')).toBe(1);
      expect(await redis.exists('cryptoduels:mm:player:0xbbb')).toBe(1);

      // Inject a failure into redis.pipeline().exec(). On the OLD pipeline-
      // based implementation, the Lua atomicPair already popped the sorted set
      // and SADDed both into induel; the JS pipeline that DELs PLAYER_KEY and
      // HSETs DUEL_KEY runs AFTER as a separate non-atomic step. If that step
      // fails, PLAYER_KEY leaks and DUEL_KEY is never written — the exact
      // production desync observed in worker logs (isInQueue=true silently,
      // tryMatch returns null forever). With all four ops moved into the Lua,
      // tryMatch no longer calls redis.pipeline() — the spy stays unused.
      const realPipeline = redis.pipeline.bind(redis);
      const pipelineSpy = vi.spyOn(redis, 'pipeline').mockImplementation(() => {
        const p = realPipeline();
        // biome-ignore lint/suspicious/noExplicitAny: test injection on mock
        (p as any).exec = vi.fn().mockRejectedValue(new Error('simulated pipeline failure'));
        return p as never;
      });

      try {
        await queue.tryMatch(1, 0);
      } catch {
        // OLD code rejects here when the pipeline fails; refactored code does
        // not call pipeline at all.
      } finally {
        pipelineSpy.mockRestore();
      }

      // Sorted set popped by the Lua.
      expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(0);
      // Both marked in-duel by the Lua.
      expect(await redis.sismember('cryptoduels:mm:induel', '0xaaa')).toBe(1);
      expect(await redis.sismember('cryptoduels:mm:induel', '0xbbb')).toBe(1);
      // PLAYER_KEYs cleaned — the atomicity invariant the refactor enforces.
      expect(await redis.exists('cryptoduels:mm:player:0xaaa')).toBe(0);
      expect(await redis.exists('cryptoduels:mm:player:0xbbb')).toBe(0);
      // DUEL_KEYs populated with the partner mapping — same invariant.
      expect(await redis.hget('cryptoduels:mm:duel:0xaaa', 'partner')).toBe('0xbbb');
      expect(await redis.hget('cryptoduels:mm:duel:0xbbb', 'partner')).toBe('0xaaa');
    });
  });

  describe('clearDuel', () => {
    it('allows player to rejoin queue after duel clears', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      await queue.clearDuel('0xaaa');
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
    });
  });

  describe('queueDepth', () => {
    it('returns correct depth per tier+gameType', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 2, 0);

      expect(await queue.queueDepth(1, 0)).toBe(2);
      expect(await queue.queueDepth(2, 0)).toBe(1);
      expect(await queue.queueDepth(3, 0)).toBe(0);
    });
  });

  describe('clear', () => {
    it('removes all players from all queues', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 1);
      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
      expect(await queue.getTotalInDuel()).toBe(0);
    });
  });

  describe('getPlayerQueueInfo', () => {
    it('RQ.1: returns correct tier/gameType for queued player', async () => {
      await queue.addPlayer('0xaaa', 3, 1);

      const info = await queue.getPlayerQueueInfo('0xaaa');
      expect(info).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — info verified non-null above
      expect(info!.tierId).toBe(3);
      // biome-ignore lint/style/noNonNullAssertion: test — info verified non-null above
      expect(info!.gameType).toBe(1);
    });

    it('RQ.2: returns null for player not in queue', async () => {
      const info = await queue.getPlayerQueueInfo('0xnonexistent');
      expect(info).toBeNull();
    });

    it('RQ.3: returns null after player is removed', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.removePlayer('0xaaa');

      const info = await queue.getPlayerQueueInfo('0xaaa');
      expect(info).toBeNull();
    });
  });

  describe('grace period (Redis TTL-based)', () => {
    it('RQ.4: removePlayer with disconnect=true saves grace entry and player is in grace', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);

      await queue.removePlayer('0xaaa', true);

      // Player is NOT in queue (isInQueue only checks sorted set), but IS in grace period
      expect(await queue.isInQueue('0xaaa')).toBe(false);
      expect(await queue.isInGracePeriod('0xaaa')).toBe(true);
      expect(await queue.queueDepth(1, 0)).toBe(1);
    });

    it('RQ.5: after voluntary removePlayer, player gets back-of-queue position', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);

      // Voluntary leave (disconnect=false) — no grace period
      await queue.removePlayer('0xaaa', false);

      // Force a later timestamp so the re-added player is definitively last
      vi.spyOn(Date, 'now').mockReturnValueOnce(Date.now() + 1000);

      // Re-add — no grace, so player goes to the back of the queue.
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        // Player gets last position, not their original position
        expect(result.position).toBe(3); // 0xbbb=1, 0xccc=2, 0xaaa=3
      }
    });
  });

  // ── M4: Redis SCAN pagination ──────────────────────────────────────

  describe('M4: Redis SCAN pagination', () => {
    it('M4.1 — getTotalWaiting with multiple scan pages (non-zero cursor first, then zero)', async () => {
      // Add players to create queue keys
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);

      // Override scan to simulate pagination: first call returns non-zero cursor,
      // second call returns '0' (end of scan)
      const _originalScan = redis.scan.bind(redis);
      let callCount = 0;
      vi.spyOn(redis, 'scan').mockImplementation(async (..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) {
          // Return one key and a non-zero cursor
          return ['42', ['cryptoduels:mm:queue:1:0']];
        }
        // Second call: return remaining key and cursor '0'
        return ['0', ['cryptoduels:mm:queue:2:0']];
      });

      const total = await queue.getTotalWaiting();
      expect(total).toBe(2);
      // scan is called 3 times: initial cursor '0' → paginated cursor '42' → final cursor '0'
      // (the mock's default scan returns all keys in one batch, but the spy forces pagination)
      expect(redis.scan).toHaveBeenCalledTimes(3);
    });

    it('M4.2 — getTotalWaiting sums zcards across all pages', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 2, 0);

      // 2 in tier 1 + 1 in tier 2 = 3
      const total = await queue.getTotalWaiting();
      expect(total).toBe(3);
    });
  });

  // ── L3: getTotalWaiting invariant ─────────────────────────────────────

  describe('L3: getTotalWaiting invariant', () => {
    it('L3.1 — getTotalWaiting equals sum of individual queueDepth calls', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 2, 0);
      await queue.addPlayer('0xddd', 2, 1);

      const depth10 = await queue.queueDepth(1, 0);
      const depth20 = await queue.queueDepth(2, 0);
      const depth21 = await queue.queueDepth(2, 1);
      const total = await queue.getTotalWaiting();

      expect(total).toBe(depth10 + depth20 + depth21);
    });

    it('L3.2 — getTotalWaiting returns 0 after clear()', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);

      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
    });
  });

  describe('error handling', () => {
    it('RQ.6: pipeline exec returns error tuple — returns false and logs error', async () => {
      await queue.addPlayer('0xaaa', 1, 0);

      // Spy on pipeline to simulate an error in one of the pipeline results
      const origPipeline = redis.pipeline.bind(redis);
      vi.spyOn(redis, 'pipeline').mockImplementationOnce(() => {
        const pipe = origPipeline();
        pipe.exec = async () => {
          // Return error tuples — [Error, null] for each command
          return [
            [new Error('READONLY'), null],
            [new Error('READONLY'), null],
          ] as [Error | null, unknown][];
        };
        return pipe;
      });

      const { logger: mockLogger } = await import('../logger.js');

      // removePlayer uses a pipeline internally — pipeline errors cause false return
      const removed = await queue.removePlayer('0xaaa');
      expect(removed).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'mm:remove_player_pipeline_error',
        expect.objectContaining({ address: '0xaaa' }),
      );
    });

    it('RQ.7: Lua call throws — error propagated', async () => {
      // RedisMatchmakingQueue uses defineCommand (`atomicAddPlayer`) instead of
      // raw `eval`. We mock the registered command directly to simulate a
      // Redis connection error during Lua execution.
      const redisForSpy = redis as unknown as {
        atomicAddPlayer: ReturnType<typeof vi.fn>;
      };
      vi.spyOn(redisForSpy, 'atomicAddPlayer').mockRejectedValueOnce(new Error('NOSCRIPT'));

      await expect(queue.addPlayer('0xaaa', 1, 0)).rejects.toThrow('NOSCRIPT');
    });

    it('RQ.8: getTotalWaiting with no keys — returns 0', async () => {
      // Fresh queue with no players at all
      const total = await queue.getTotalWaiting();
      expect(total).toBe(0);
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // Pair invariant + address normalization — replicated from PR #172
  //
  // These tests mirror the MatchmakingQueue (in-memory) invariants added
  // in PR #172 to close CONC.1, CONC.2 / GAP-D, and address normalization.
  // Without these, production (which runs on Redis) still has the pair
  // invariant bug that the earlier PR was supposed to fix.
  //
  // LIMITATION: mock-redis-store executes Lua commands via internal
  // atomicAddPlayer/atomicPair/atomicClearDuel implementations, which
  // covers most semantics but is not identical to real Redis. The
  // atomic `clearDuel` Lua script is still best validated end-to-end
  // against a real Redis (see follow-up for testcontainers).
  // ══════════════════════════════════════════════════════════════════════

  describe('pair invariant + address normalization', () => {
    it('PI.1: clear() releases matchedPlayers so previously-matched players can rejoin', async () => {
      // Match two players — both get flagged as in-flight/in-duel
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      // Full reset (shutdown path) — must release every trace of the pair
      await queue.clear();

      // Re-add must succeed — no stale in-duel flag
      const a = await queue.addPlayer('0xaaa', 1, 0);
      const b = await queue.addPlayer('0xbbb', 1, 0);
      expect(a.success).toBe(true);
      expect(b.success).toBe(true);
      expect(await queue.getTotalInDuel()).toBe(0);
    });

    it('PI.2: clearDuel(addr) also releases partner (pair invariant)', async () => {
      // Match two players
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();

      // Both should be in-duel
      expect(await queue.isInDuel('0xaaa')).toBe(true);
      expect(await queue.isInDuel('0xbbb')).toBe(true);

      // Clear only ONE side — the callsite in bot-recovery.ts only
      // calls clearDuel(botAddress). Without pair cleanup, the human
      // partner stays stuck in the in-duel set forever.
      await queue.clearDuel('0xaaa');

      // Both sides must now be cleared (pair invariant)
      expect(await queue.isInDuel('0xaaa')).toBe(false);
      expect(await queue.isInDuel('0xbbb')).toBe(false);

      // And the partner can rejoin the queue immediately
      const rejoin = await queue.addPlayer('0xbbb', 1, 0);
      expect(rejoin.success).toBe(true);
    });

    it('PI.3: addPlayer normalizes mixed-case addresses to lowercase', async () => {
      // SIWE auth stores ws.address as lowercase. Public API must
      // accept any case and normalize consistently so downstream
      // lookups (isInQueue, isInDuel, clearDuel) all agree.
      const mixed = '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01' as `0x${string}`;
      const lower = '0xabcdef0123456789abcdef0123456789abcdef01' as `0x${string}`;

      const result = await queue.addPlayer(mixed, 1, 0);
      expect(result.success).toBe(true);

      // Lookups with either case must both see the player
      expect(await queue.isInQueue(mixed)).toBe(true);
      expect(await queue.isInQueue(lower)).toBe(true);

      // Duplicate in same tier+gameType must be rejected (ZSCORE)
      const dup = await queue.addPlayer(lower, 1, 0);
      expect(dup.success).toBe(false);
      if (!dup.success) {
        expect(dup.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('PI.4: getTotalInDuel() is always even after clearDuel (no orphaned half-pairs)', async () => {
      // Seed 4 players → 2 pairs
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);
      await queue.addPlayer('0xddd', 1, 0);
      await queue.tryMatch(1, 0);
      await queue.tryMatch(1, 0);
      expect(await queue.getTotalInDuel()).toBe(4);

      // Clear one side of each pair — the invariant "in-duel count is
      // always even" must hold because clearDuel releases both sides.
      await queue.clearDuel('0xaaa');
      expect(await queue.getTotalInDuel()).toBe(2);
      await queue.clearDuel('0xccc');
      expect(await queue.getTotalInDuel()).toBe(0);
    });

    it('PI.5: clearDuel(addr) on an address with no duel record is a no-op', async () => {
      // clearDuel is called from many callsites (bot-recovery, processor,
      // duel-reaper) and may race with other cleanup paths. Double-clear
      // or clearing an already-released address must not throw.
      await expect(queue.clearDuel('0xnonexistent')).resolves.toBeUndefined();

      // And after matching + clearing + clearing again, still no-op
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);
      await queue.clearDuel('0xaaa');
      await expect(queue.clearDuel('0xaaa')).resolves.toBeUndefined();
      await expect(queue.clearDuel('0xbbb')).resolves.toBeUndefined();
    });
  });
});
