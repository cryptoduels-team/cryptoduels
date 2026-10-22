/**
 * RedisMatchmakingQueue tests — against a real Redis (wire tier).
 *
 * Exercises the real Lua scripts (ATOMIC_ADD_PLAYER_LUA + atomic-pair.lua) as
 * the server executes them, including their atomicity and TTL behaviour.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { probeWireRedis, useWireRedis } from '../testing/redis-wire.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { addrAAA, addrBBB, addrCCC, addrDDD, addrNone } from './test-addresses.js';

const available = await probeWireRedis();

describe.skipIf(!available)('RedisMatchmakingQueue (wire)', () => {
  const wire = useWireRedis();
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = wire();
    queue = new RedisMatchmakingQueue(redis);
    await queue.clear();
  });

  describe('addPlayer', () => {
    it('adds a player to the queue and returns position', async () => {
      const result = await queue.addPlayer(addrAAA, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.position).toBe(1);
      }
    });

    it('rejects player already in queue', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      // Same tier+gameType — ZSCORE catches duplicate in THIS queue
      const result = await queue.addPlayer(addrAAA, 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('rejects player in active duel', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.tryMatch(1, 0);

      const result = await queue.addPlayer(addrAAA, 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_DUEL');
      }
    });

    it('tracks total waiting count', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 2, 0);
      expect(await queue.getTotalWaiting()).toBe(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from the queue', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      expect(await queue.removePlayer(addrAAA)).toBe(true);
      expect(await queue.isInQueue(addrAAA)).toBe(false);
    });

    it('returns false for player not in queue', async () => {
      expect(await queue.removePlayer(addrNone)).toBe(false);
    });
  });

  describe('tryMatch', () => {
    it('matches first two players in same tier (FIFO)', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 1, 0);

      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrBBB);
    });

    it('returns null when fewer than 2 players', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
    });

    it('preserves the lone player in queue with original score after a failed match attempt', async () => {
      // Direct coverage of the `#pair == 2 then ZADD` branch inside the Lua:
      // the single popped entry must be re-added with its original joinedAt
      // score so FIFO order is preserved across spurious tryMatch calls.
      await queue.addPlayer(addrAAA, 1, 0);
      const beforeScore = await redis.zscore('cryptoduels:mm:queue:1:0', addrAAA);

      expect(await queue.tryMatch(1, 0)).toBeNull();

      expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(1);
      expect(await redis.zscore('cryptoduels:mm:queue:1:0', addrAAA)).toBe(beforeScore);
    });

    it('marks matched players as in duel', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.tryMatch(1, 0);

      expect(await queue.isInDuel(addrAAA)).toBe(true);
      expect(await queue.isInDuel(addrBBB)).toBe(true);
    });

    it('does not cross-match different tiers', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 2, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(2, 0)).toBeNull();
    });

    it('does not cross-match different game types', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 1);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(1, 1)).toBeNull();
    });

    it('keeps PLAYER_KEY + DUEL_KEY consistent with the popped sorted set under post-pop failure (atomicity invariant)', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      expect(await redis.exists('cryptoduels:mm:player:' + addrAAA)).toBe(1);
      expect(await redis.exists('cryptoduels:mm:player:' + addrBBB)).toBe(1);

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
        // Stub exec on the pipeline mock so the error path is exercised.
        (p as unknown as { exec: ReturnType<typeof vi.fn> }).exec = vi
          .fn()
          .mockRejectedValue(new Error('simulated pipeline failure'));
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
      expect(await redis.sismember('cryptoduels:mm:induel', addrAAA)).toBe(1);
      expect(await redis.sismember('cryptoduels:mm:induel', addrBBB)).toBe(1);
      // The spy must have stayed unused: if tryMatch ever reaches for a separate
      // pipeline again, the four operations stop being atomic and this invariant
      // is no longer guaranteed by the Lua.
      expect(pipelineSpy).not.toHaveBeenCalled();
      // PLAYER_KEYs cleaned — the atomicity invariant the refactor enforces.
      expect(await redis.exists('cryptoduels:mm:player:' + addrAAA)).toBe(0);
      expect(await redis.exists('cryptoduels:mm:player:' + addrBBB)).toBe(0);
      // DUEL_KEYs populated with the partner mapping — same invariant.
      expect(await redis.hget('cryptoduels:mm:duel:' + addrAAA, 'partner')).toBe(addrBBB);
      expect(await redis.hget('cryptoduels:mm:duel:' + addrBBB, 'partner')).toBe(addrAAA);
    });
  });

  describe('clearDuel', () => {
    it('allows player to rejoin queue after duel clears', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.tryMatch(1, 0);

      await queue.clearDuel(addrAAA);
      const result = await queue.addPlayer(addrAAA, 1, 0);
      expect(result.success).toBe(true);
    });
  });

  describe('queueDepth', () => {
    it('returns correct depth per tier+gameType', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 2, 0);

      expect(await queue.queueDepth(1, 0)).toBe(2);
      expect(await queue.queueDepth(2, 0)).toBe(1);
      expect(await queue.queueDepth(3, 0)).toBe(0);
    });
  });

  describe('clear', () => {
    it('removes all players from all queues', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 2, 1);
      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
      expect(await queue.getTotalInDuel()).toBe(0);
    });

    it('clears more keys than one SCAN page holds', async () => {
      // COUNT is 100: a full queue spans several pages, and a single-page clear
      // would leave the rest behind while reporting success.
      const pipeline = redis.pipeline();
      for (let tierId = 1; tierId <= 120; tierId++) {
        pipeline.zadd(`cryptoduels:mm:queue:${tierId}:0`, tierId, addrAAA);
      }
      await pipeline.exec();

      await queue.clear();

      expect(await redis.keys('cryptoduels:mm:*')).toHaveLength(0);
    });

    it('raises when a DEL fails instead of leaving stale keys silently', async () => {
      await queue.addPlayer(addrAAA, 1, 0);

      // A per-command failure inside exec() resolves as [err, result]; if the
      // caller swallows it, the key survives and the queue looks empty.
      const failing = new Proxy(redis, {
        get: (target, prop, receiver) =>
          prop === 'pipeline'
            ? () => {
                const p = target.pipeline();
                const realDel = p.del.bind(p);
                p.del = ((...args: unknown[]) => {
                  realDel(...(args as [string]));
                  return p;
                }) as typeof p.del;
                p.exec = (async () => [[new Error('DEL failed'), null]]) as typeof p.exec;
                return p;
              }
            : Reflect.get(target, prop, receiver),
      });
      const queueWithFailingPipeline = new RedisMatchmakingQueue(failing);

      await expect(queueWithFailingPipeline.clear()).rejects.toThrow('DEL failed');
    });
  });

  describe('getPlayerQueueInfo', () => {
    it('RQ.1: returns correct tier/gameType for queued player', async () => {
      await queue.addPlayer(addrAAA, 3, 1);

      const info = await queue.getPlayerQueueInfo(addrAAA);
      expect(info).not.toBeNull();
      expect(info!.tierId).toBe(3);
      expect(info!.gameType).toBe(1);
    });

    it('RQ.2: returns null for player not in queue', async () => {
      const info = await queue.getPlayerQueueInfo(addrNone);
      expect(info).toBeNull();
    });

    it('RQ.3: returns null after player is removed', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.removePlayer(addrAAA);

      const info = await queue.getPlayerQueueInfo(addrAAA);
      expect(info).toBeNull();
    });
  });

  describe('grace period (Redis TTL-based)', () => {
    it('RQ.4: removePlayer with disconnect=true saves grace entry and player is in grace', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);

      await queue.removePlayer(addrAAA, true);

      // Player is NOT in queue (isInQueue only checks sorted set), but IS in grace period
      expect(await queue.isInQueue(addrAAA)).toBe(false);
      expect(await queue.isInGracePeriod(addrAAA)).toBe(true);
      expect(await queue.queueDepth(1, 0)).toBe(1);
    });

    it('RQ.5: after voluntary removePlayer, player gets back-of-queue position', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 1, 0);

      // Voluntary leave (disconnect=false) — no grace period
      await queue.removePlayer(addrAAA, false);

      // Force a later timestamp so the re-added player is definitively last
      vi.spyOn(Date, 'now').mockReturnValueOnce(Date.now() + 1000);

      // Re-add — no grace, so player goes to the back of the queue.
      const result = await queue.addPlayer(addrAAA, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        // Player gets last position, not their original position
        expect(result.position).toBe(3); // 0xbbb=1, 0xccc=2, 0xaaa=3
      }
    });
  });

  // ── M4: Redis SCAN pagination ──────────────────────────────────────

  describe('M4: Redis SCAN pagination', () => {
    it('M4.1 — getTotalWaiting walks every SCAN page instead of the first', async () => {
      // SCAN returns roughly COUNT keys per call, so a bucket is only correct if
      // the cursor is followed to the end. Create more queue keys than one page
      // (COUNT is 100) and give each a member: a single-page reader reports
      // ~100 here instead of the full total.
      const KEYS_TO_CROSS_ONE_PAGE = 120;
      const pipeline = redis.pipeline();
      for (let tierId = 1; tierId <= KEYS_TO_CROSS_ONE_PAGE; tierId++) {
        pipeline.zadd(`cryptoduels:mm:queue:${tierId}:0`, tierId, addrAAA);
      }
      await pipeline.exec();

      expect(await queue.getTotalWaiting()).toBe(KEYS_TO_CROSS_ONE_PAGE);
    });

    it('M4.2 — getTotalWaiting sums zcards across all pages', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 2, 0);

      // 2 in tier 1 + 1 in tier 2 = 3
      const total = await queue.getTotalWaiting();
      expect(total).toBe(3);
    });
  });

  // ── L3: getTotalWaiting invariant ─────────────────────────────────────

  describe('L3: getTotalWaiting invariant', () => {
    it('L3.1 — getTotalWaiting equals sum of individual queueDepth calls', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 2, 0);
      await queue.addPlayer(addrDDD, 2, 1);

      const depth10 = await queue.queueDepth(1, 0);
      const depth20 = await queue.queueDepth(2, 0);
      const depth21 = await queue.queueDepth(2, 1);
      const total = await queue.getTotalWaiting();

      expect(total).toBe(depth10 + depth20 + depth21);
    });

    it('L3.2 — getTotalWaiting returns 0 after clear()', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 2, 0);

      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
    });
  });

  describe('error handling', () => {
    it('RQ.6: atomicRemovePlayer — ZREM + DEL executed atomically, no pipeline', async () => {
      await queue.addPlayer(addrAAA, 1, 0);
      // Verify player is in queue before removal
      expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(1);
      expect(await redis.exists('cryptoduels:mm:player:' + addrAAA)).toBe(1);

      const removed = await queue.removePlayer(addrAAA);
      expect(removed).toBe(true);
      // Verify sorted set entry and player hash both removed atomically
      expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(0);
      expect(await redis.exists('cryptoduels:mm:player:' + addrAAA)).toBe(0);
    });

    it('RQ.7: Lua call throws — error propagated', async () => {
      // RedisMatchmakingQueue uses defineCommand (`atomicAddPlayer`) instead of
      // raw `eval`. We mock the registered command directly to simulate a
      // Redis connection error during Lua execution.
      const redisForSpy = redis as unknown as {
        atomicAddPlayer: ReturnType<typeof vi.fn>;
      };
      vi.spyOn(redisForSpy, 'atomicAddPlayer').mockRejectedValueOnce(new Error('NOSCRIPT'));

      await expect(queue.addPlayer(addrAAA, 1, 0)).rejects.toThrow('NOSCRIPT');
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
  // These run against a real server, so the atomic `clearDuel` Lua script is
  // validated by the same execution path production uses.
  // ══════════════════════════════════════════════════════════════════════

  describe('pair invariant + address normalization', () => {
    it('PI.1: clear() releases matchedPlayers so previously-matched players can rejoin', async () => {
      // Match two players — both get flagged as in-flight/in-duel
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.tryMatch(1, 0);

      // Full reset (shutdown path) — must release every trace of the pair
      await queue.clear();

      // Re-add must succeed — no stale in-duel flag
      const a = await queue.addPlayer(addrAAA, 1, 0);
      const b = await queue.addPlayer(addrBBB, 1, 0);
      expect(a.success).toBe(true);
      expect(b.success).toBe(true);
      expect(await queue.getTotalInDuel()).toBe(0);
    });

    it('PI.2: clearDuel(addr) also releases partner (pair invariant)', async () => {
      // Match two players
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();

      // Both should be in-duel
      expect(await queue.isInDuel(addrAAA)).toBe(true);
      expect(await queue.isInDuel(addrBBB)).toBe(true);

      // Clear only ONE side — the callsite in bot-recovery.ts only
      // calls clearDuel(botAddress). Without pair cleanup, the human
      // partner stays stuck in the in-duel set forever.
      await queue.clearDuel(addrAAA);

      // Both sides must now be cleared (pair invariant)
      expect(await queue.isInDuel(addrAAA)).toBe(false);
      expect(await queue.isInDuel(addrBBB)).toBe(false);

      // And the partner can rejoin the queue immediately
      const rejoin = await queue.addPlayer(addrBBB, 1, 0);
      expect(rejoin.success).toBe(true);
    });

    it('PI.3: addPlayer normalizes mixed-case addresses to lowercase', async () => {
      // SIWE auth stores ws.address as lowercase. Public API must
      // accept any case and normalize consistently so downstream
      // lookups (isInQueue, isInDuel, clearDuel) all agree.
      const mixed = '0xabCDeF0123456789AbcdEf0123456789aBCDEF01' as `0x${string}`;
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
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.addPlayer(addrCCC, 1, 0);
      await queue.addPlayer(addrDDD, 1, 0);
      await queue.tryMatch(1, 0);
      await queue.tryMatch(1, 0);
      expect(await queue.getTotalInDuel()).toBe(4);

      // Clear one side of each pair — the invariant "in-duel count is
      // always even" must hold because clearDuel releases both sides.
      await queue.clearDuel(addrAAA);
      expect(await queue.getTotalInDuel()).toBe(2);
      await queue.clearDuel(addrCCC);
      expect(await queue.getTotalInDuel()).toBe(0);
    });

    it('PI.5: clearDuel(addr) on an address with no duel record is a no-op', async () => {
      // clearDuel is called from many callsites (bot-recovery, processor,
      // duel-reaper) and may race with other cleanup paths. Double-clear
      // or clearing an already-released address must not throw.
      await expect(queue.clearDuel(addrNone)).resolves.toBeUndefined();

      // And after matching + clearing + clearing again, still no-op
      await queue.addPlayer(addrAAA, 1, 0);
      await queue.addPlayer(addrBBB, 1, 0);
      await queue.tryMatch(1, 0);
      await queue.clearDuel(addrAAA);
      await expect(queue.clearDuel(addrAAA)).resolves.toBeUndefined();
      await expect(queue.clearDuel(addrBBB)).resolves.toBeUndefined();
    });
  });
});
