/**
 * Wire-level Redis tests — closes the wire-level gap from
 * docs/constitutions/MATCHMAKING-CONSTITUTION.md by validating invariants against a
 * REAL Redis instance (Memurai locally), not ioredis-mock.
 *
 * Suffix `.wire.test.ts` distinguishes this category from `.integration.test.ts`
 * (which means "real components + mocked infrastructure", e.g. reconcile).
 * Wire-level = real infrastructure speaking actual TCP/RESP.
 *
 * What ioredis-mock CANNOT validate (and Redis real DOES):
 *   1. Lua atomicity under Promise.all — the "3 matches from 5 players"
 *      counterexample we hit when first writing matchmaking-multi-worker.
 *      Real Redis serializes EVAL globally; the mock interleaves them.
 *   2. True cross-client concurrency on the same backend.
 *   3. SCAN cursor semantics, MULTI/EXEC observable atomicity.
 *
 * Skips cleanly if no Redis is reachable at REDIS_URL (default
 * redis://localhost:6379) — local devs without Memurai installed see
 * the rest of their suite green.
 *
 * Run via: pnpm --filter worker test:integration
 */

import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import type { GameType } from '@cryptoduels/shared/types/duel';
import fc from 'fast-check';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MatchResult } from '../infra/interfaces.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { PLAYER_KEY } from './redis-queue-keys.js';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

async function probeRedis(): Promise<boolean> {
  const url = new URL(REDIS_URL);
  return new Promise((resolve) => {
    const socket = new Socket();
    const fail = () => {
      socket.destroy();
      resolve(false);
    };
    socket.setTimeout(800);
    socket.once('error', fail);
    socket.once('timeout', fail);
    socket.connect(Number(url.port || 6379), url.hostname, () => {
      socket.end();
      resolve(true);
    });
  });
}

const REDIS_AVAILABLE = await probeRedis();
const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;

if (!REDIS_AVAILABLE) {
  console.warn(
    `[integration] Redis not reachable at ${REDIS_URL} — skipping wire-level tests. Install Memurai locally or set REDIS_URL.`,
  );
}

const arbAddr = fc.stringMatching(/^[0-9a-f]{40}$/).map((hex) => `0x${hex}` as `0x${string}`);

const arbGameType = fc.constantFrom(0, 1, 2) as fc.Arbitrary<GameType>;
const arbTierId = fc.constantFrom(1, 2, 3);

const arbUniqueAddrs = (min: number, max: number) =>
  fc.uniqueArray(arbAddr, {
    minLength: min,
    maxLength: max,
    selector: (a) => a.toLowerCase(),
  });

describeIfRedis(
  `Wire-level Redis — invariants under real concurrency (run-id ${randomUUID().slice(0, 6)})`,
  () => {
    // DB 15 isolates from any other Memurai use on this machine. Single-dev
    // local install — safe assumption for CryptoDuels testnet workflow.
    let redis: Redis;

    beforeAll(async () => {
      redis = new Redis(REDIS_URL, {
        db: 15,
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        connectTimeout: 2000,
      });
      await redis.connect();
    });

    beforeEach(async () => {
      await redis.flushdb();
    });

    afterAll(async () => {
      if (!redis) return;
      await redis.flushdb();
      await redis.quit();
    });

    // ─── Lua atomicity under Promise.all ─────────────────────────────
    // The killer test: this exact pattern produced impossible
    // counterexamples ("3 matches from 5 players") on ioredis-mock.
    // Real Redis must serialize EVAL globally — exactly floor(N/2)
    // matches, never overlap.
    it('atomic Lua under Promise.all — concurrent tryMatch produce exactly floor(N/2) non-overlapping pairs', async () => {
      await fc.assert(
        fc.asyncProperty(
          arbUniqueAddrs(4, 12),
          arbGameType,
          arbTierId,
          async (addresses, gameType, tierId) => {
            await redis.flushdb();
            const queue = new RedisMatchmakingQueue(redis);

            let joined = 0;
            for (const addr of addresses) {
              const r = await queue.addPlayer(addr, tierId, gameType);
              if (r.success) joined++;
            }

            const results = await Promise.all(
              Array.from({ length: addresses.length }, () => queue.tryMatch(tierId, gameType)),
            );

            const seen = new Set<string>();
            let matchCount = 0;
            for (const m of results) {
              if (!m) continue;
              matchCount++;
              const p1 = m.player1.toLowerCase();
              const p2 = m.player2.toLowerCase();
              expect(seen.has(p1)).toBe(false);
              expect(seen.has(p2)).toBe(false);
              seen.add(p1);
              seen.add(p2);
            }

            expect(matchCount).toBe(Math.floor(joined / 2));
          },
        ),
        { numRuns: 15 },
      );
    });

    // ─── Multi-worker against shared real Redis ──────────────────────
    it('two RedisMatchmakingQueue instances racing on the same backend never overlap', async () => {
      await fc.assert(
        fc.asyncProperty(
          arbUniqueAddrs(4, 12),
          arbGameType,
          arbTierId,
          async (addresses, gameType, tierId) => {
            await redis.flushdb();
            const wA = new RedisMatchmakingQueue(redis);
            const wB = new RedisMatchmakingQueue(redis);

            let joined = 0;
            for (const addr of addresses) {
              const r = await wA.addPlayer(addr, tierId, gameType);
              if (r.success) joined++;
            }

            const calls: Promise<MatchResult | null>[] = [];
            for (let i = 0; i < addresses.length; i++) {
              calls.push((i % 2 === 0 ? wA : wB).tryMatch(tierId, gameType));
            }
            const results = await Promise.all(calls);

            const seen = new Set<string>();
            let matchCount = 0;
            for (const m of results) {
              if (!m) continue;
              matchCount++;
              expect(seen.has(m.player1.toLowerCase())).toBe(false);
              expect(seen.has(m.player2.toLowerCase())).toBe(false);
              seen.add(m.player1.toLowerCase());
              seen.add(m.player2.toLowerCase());
            }

            expect(matchCount).toBe(Math.floor(joined / 2));
          },
        ),
        { numRuns: 15 },
      );
    });

    // ─── Conservation under concurrent mixed workload ────────────────
    it('conservation holds under mixed concurrent ops (joins + matches)', async () => {
      await fc.assert(
        fc.asyncProperty(
          arbUniqueAddrs(8, 16),
          arbGameType,
          arbTierId,
          async (addresses, gameType, tierId) => {
            await redis.flushdb();
            const queue = new RedisMatchmakingQueue(redis);

            const addResults = await Promise.all(
              addresses.map((addr) => queue.addPlayer(addr, tierId, gameType)),
            );
            const joined = addResults.filter((r) => r.success).length;

            await Promise.all(
              Array.from({ length: addresses.length }, () => queue.tryMatch(tierId, gameType)),
            );

            const queueDepth = await queue.queueDepth(tierId, gameType);
            const duelCount = await queue.getTotalInDuel();

            // joined == queue + duels (every survivor accounted for)
            expect(queueDepth + duelCount).toBe(joined);
            // Every duel has exactly 2 players
            expect(duelCount % 2).toBe(0);
          },
        ),
        { numRuns: 15 },
      );
    });

    // ─── TTL safety net for crash recovery ────────────────────────────
    // If the worker crashes between addPlayer and tryMatch/removePlayer,
    // the in-memory queue-timeout setTimeout is lost. Without a TTL on
    // cryptoduels:mm:player:{addr}, the key remains in Redis indefinitely and the
    // player sees ALREADY_IN_QUEUE forever on reconnect.
    //
    // The Lua atomic-add-player script must EXPIRE the player key so
    // crash-orphaned entries auto-cleanup after a generous timeout.
    it('addPlayer sets TTL safety net on cryptoduels:mm:player key (crash recovery)', async () => {
      await redis.flushdb();
      const queue = new RedisMatchmakingQueue(redis);
      const addr = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

      const result = await queue.addPlayer(addr, 1, 0);
      expect(result.success).toBe(true);

      // TTL must be set (positive integer of seconds remaining).
      // -1 means no TTL (key persists forever — the bug we're fixing).
      // -2 means key doesn't exist.
      const ttl = await redis.ttl(PLAYER_KEY(addr));
      // The expected value is written out rather than read from the constant: a
      // test that compares the constant against itself would pass with any value
      // in it, which defeats the purpose. Changing the policy has to cost a
      // deliberate edit here.
      const EXPECTED_TTL_SECONDS = 600; // PLAYER_KEY_TTL_SECONDS + 0..3s jitter
      expect(ttl).toBeGreaterThan(EXPECTED_TTL_SECONDS - 5);
      expect(ttl).toBeLessThanOrEqual(EXPECTED_TTL_SECONDS + 3);
    });

    it('addPlayer TTL is fresh on each successful add (no stale carryover)', async () => {
      await redis.flushdb();
      const queue = new RedisMatchmakingQueue(redis);
      const addrA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
      const addrB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

      await queue.addPlayer(addrA, 1, 0);
      await queue.addPlayer(addrB, 1, 0);

      const ttlA = await redis.ttl(PLAYER_KEY(addrA));
      const ttlB = await redis.ttl(PLAYER_KEY(addrB));

      // Both players get fresh TTLs (within a few seconds of each other)
      expect(Math.abs(ttlA - ttlB)).toBeLessThan(5);
    });

    /**
     * defineCommand resilience under SCRIPT FLUSH.
     *
     * After registering a Lua script via defineCommand, ioredis caches the
     * SHA1 and uses EVALSHA on subsequent calls. If a Redis admin runs
     * `SCRIPT FLUSH` (or Redis restarts and loses the cache), the next
     * EVALSHA returns NOSCRIPT — ioredis transparently re-loads the script
     * via EVAL and retries. This test exercises that recovery path against
     * real Redis (the previous `redis.eval()` raw implementation could not
     * leverage this because there was no cached SHA to invalidate).
     */
    it('addPlayer recovers after SCRIPT FLUSH (defineCommand NOSCRIPT fallback)', async () => {
      await redis.flushdb();
      const queue = new RedisMatchmakingQueue(redis);
      const addrA = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
      const addrB = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

      // First add: ioredis caches the script SHA via SCRIPT LOAD.
      const r1 = await queue.addPlayer(addrA, 1, 0);
      expect(r1.success).toBe(true);

      // Admin wipes the script cache server-side.
      await redis.script('FLUSH');

      // Next add: EVALSHA fails (NOSCRIPT), ioredis must recover via EVAL.
      const r2 = await queue.addPlayer(addrB, 1, 0);
      expect(r2.success).toBe(true);

      // And tryMatch must also recover (tests atomicPair script).
      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
    });
  },
);
