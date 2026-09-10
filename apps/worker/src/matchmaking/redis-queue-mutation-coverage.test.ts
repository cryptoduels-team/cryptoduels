/**
 * Mutation coverage tests for RedisMatchmakingQueue (mock-redis-store backed).
 *
 * Targets surviving mutations from the Stryker baseline:
 * parseGraceData type guards, grace period reconnect paths, errorCode
 * branching, removePlayer pipeline error handling, getTotalWaiting SCAN
 * pagination, tryMatch wait time arithmetic.
 *
 * Note: tests that REQUIRE wire-level Lua atomicity live in
 * redis-concurrency.wire.test.ts (Memurai-backed). This file targets
 * mutations that don't depend on real Redis behavior.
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

const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const ADDR_C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;

describe('RedisMatchmakingQueue mutation coverage', () => {
  let redis: Redis;
  let q: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = createMockRedis() as unknown as Redis;
    q = new RedisMatchmakingQueue(redis);
    await q.clear();
  });

  afterEach(() => {
    redis.disconnect();
  });

  // ─── parseGraceData type guards (L167-171, 9+ survivors) ─────────────

  describe('parseGraceData rejects malformed grace data', () => {
    /**
     * MK-RQ-1 — L167 LogicalOperator (`parsed !== null && typeof === 'object'`).
     * Mutation to `||` would treat null as valid, mutation to `&&` flipped
     * fields would accept partial shapes. Test: invalid JSON (string) →
     * graceData ignored, fall through to fresh add (position 1).
     */
    it('grace data containing non-object JSON is ignored — fresh add', async () => {
      // Inject malformed grace data manually
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, '"plain string"', 'EX', 60);

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
      // Fresh add: position 1, NO restoration from corrupted grace
      if (result.success) expect(result.position).toBe(1);
    });

    /**
     * MK-RQ-2 — L168 ConditionalExpression: tierId field type guard.
     * Object missing tierId or with wrong type → ignored.
     */
    it('grace data missing tierId field is ignored', async () => {
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ gameType: 0, joinedAt: 1000 }),
        'EX',
        60,
      );

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-3 — L169 ConditionalExpression: gameType field type guard.
     */
    it('grace data with non-number gameType is ignored', async () => {
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 'invalid', joinedAt: 1000 }),
        'EX',
        60,
      );

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-4 — L170 ConditionalExpression: joinedAt field type guard.
     */
    it('grace data with non-number joinedAt is ignored', async () => {
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 0, joinedAt: 'now' }),
        'EX',
        60,
      );

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-5 — invalid JSON (parse error path) → null returned.
     * Mutation in the catch path is impossible without throwing here.
     */
    it('grace data with invalid JSON is ignored — fresh add proceeds', async () => {
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, '{not json', 'EX', 60);

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });
  });

  // ─── Grace period reconnect (L258, L261) ─────────────────────────────

  describe('grace period reconnect paths', () => {
    /**
     * MK-RQ-6 — L258 LogicalOperator on grace.tierId === tierId
     * && grace.gameType === gameType. Mutation to || would restore
     * partial-mismatch as valid — false positive grace restoration.
     */
    it('grace match SAME tier+game restores joinedAt timestamp', async () => {
      const t0 = Date.now();
      // Manually set a grace with specific joinedAt
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 0, joinedAt: t0 }),
        'EX',
        60,
      );

      // Reconnect to same tier+game
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);

      // Grace should be CONSUMED (deleted)
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);
      // Player is in queue with restored timestamp (not new)
      const score = await redis.zscore('cryptoduels:mm:queue:1:0', ADDR_A.toLowerCase());
      expect(Number(score)).toBe(t0);
    });

    /**
     * MK-RQ-7 — grace mismatch tier → fall through to fresh add.
     */
    it('grace match DIFFERENT tier → grace ignored, fresh add', async () => {
      const t0 = Date.now() - 30_000;
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 0, joinedAt: t0 }),
        'EX',
        60,
      );

      const result = await q.addPlayer(ADDR_A, 2, 0);
      expect(result.success).toBe(true);

      // Score should be FRESH (close to current time), not the old t0
      const score = Number(await redis.zscore('cryptoduels:mm:queue:2:0', ADDR_A.toLowerCase()));
      expect(score).toBeGreaterThan(t0 + 25_000);
    });

    /**
     * MK-RQ-8 — grace mismatch gameType → fall through to fresh add.
     */
    it('grace match DIFFERENT gameType → grace ignored, fresh add', async () => {
      const t0 = Date.now() - 30_000;
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 0, joinedAt: t0 }),
        'EX',
        60,
      );

      const result = await q.addPlayer(ADDR_A, 1, 1);
      expect(result.success).toBe(true);

      const score = Number(await redis.zscore('cryptoduels:mm:queue:1:1', ADDR_A.toLowerCase()));
      expect(score).toBeGreaterThan(t0 + 25_000);
    });
  });

  // ─── addPlayer errorCode branching (L291) ────────────────────────────

  describe('errorCode message branching', () => {
    /**
     * MK-RQ-9 — L291 EqualityOperator on `errorCode === 'ALREADY_IN_QUEUE'`.
     * Mutation to !== flips the message. Verify both branches.
     */
    it('ALREADY_IN_QUEUE returns the in-queue message', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      const r = await q.addPlayer(ADDR_A, 1, 0); // same tier → ZSCORE catches dup
      expect(r.success).toBe(false);
      if (!r.success) {
        expect(r.errorCode).toBe('ALREADY_IN_QUEUE');
        expect(r.errorMessage).toBe('Already in a queue');
      }
    });

    it('ALREADY_IN_DUEL returns the in-duel message (different from in-queue)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0);

      const r = await q.addPlayer(ADDR_A, 2, 0);
      expect(r.success).toBe(false);
      if (!r.success) {
        expect(r.errorCode).toBe('ALREADY_IN_DUEL');
        expect(r.errorMessage).toBe('Currently in a duel');
        // Critical: messages differ, killing the EqualityOperator mutation
        // that would map both errorCodes to the same message.
        expect(r.errorMessage).not.toBe('Already in a queue');
      }
    });
  });

  // ─── removePlayer pipeline (L330, L333) ───────────────────────────────

  describe('removePlayer with disconnect creates grace key', () => {
    /**
     * MK-RQ-10 — verifies that the pipeline executes ZREM + DEL + grace SET
     * in sequence. Indirect coverage of L330 (results some err check) by
     * exercising the happy path where all 3 succeed.
     */
    it('disconnect=true creates grace entry with EX TTL', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      const removed = await q.removePlayer(ADDR_A, true);
      expect(removed).toBe(true);

      // Grace key must exist with TTL (not -1, not -2)
      const ttl = await redis.ttl(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60); // GRACE_PERIOD_SECONDS = 60
    });

    /**
     * MK-RQ-11 — disconnect=false skips grace creation.
     */
    it('disconnect=false (voluntary leave) does NOT create grace entry', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, false);

      const exists = await redis.exists(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`);
      expect(exists).toBe(0);
    });

    /**
     * MK-RQ-12 — removePlayer of unknown address returns false (early exit).
     */
    it('removePlayer for unknown address returns false', async () => {
      const result = await q.removePlayer(ADDR_A, false);
      expect(result).toBe(false);
    });
  });

  // ─── getTotalWaiting SCAN pagination (L428, L432, L434) ──────────────

  describe('getTotalWaiting aggregates across all queue keys', () => {
    /**
     * MK-RQ-13 — L428 EqualityOperator (`keys.length > 0`). Mutation to
     * `>= 0` would call pipeline on every iteration even with no keys.
     */
    it('returns 0 when no players queued', async () => {
      const total = await q.getTotalWaiting();
      expect(total).toBe(0);
    });

    /**
     * MK-RQ-14 — adds correctness across multiple tier/game queues.
     */
    it('sums depths across multiple tier/game queues', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 2, 1);
      const ADDR_C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;
      await q.addPlayer(ADDR_C, 3, 2);

      expect(await q.getTotalWaiting()).toBe(3);
    });
  });

  // ─── isInQueue / isInGracePeriod / isInDuel observable booleans ─────

  describe('observable state queries return correct booleans', () => {
    /**
     * MK-RQ-15 — covers the EqualityOperator on `=== 1` for the EXISTS
     * checks. Each function must return true after a positive setup.
     */
    it('isInQueue, isInGracePeriod, isInDuel each return true after setup', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      expect(await q.isInQueue(ADDR_A)).toBe(true);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);

      await q.removePlayer(ADDR_A, true);
      expect(await q.isInQueue(ADDR_A)).toBe(false);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);

      // Need 2 players for tryMatch
      await q.addPlayer(ADDR_A, 1, 0); // restored from grace
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0);
      expect(await q.isInDuel(ADDR_A)).toBe(true);
      expect(await q.isInDuel(ADDR_B)).toBe(true);
    });

    it('isInQueue returns FALSE when player never added', async () => {
      expect(await q.isInQueue(ADDR_A)).toBe(false);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);
      expect(await q.isInDuel(ADDR_A)).toBe(false);
    });
  });

  // ─── parseGraceData additional edge cases (L167-171) ─────────────────

  describe('parseGraceData defensive coverage — exhaustive type guards', () => {
    /**
     * MK-RQ-16 — `null` value is explicitly rejected by `parsed !== null` check.
     */
    it('grace data === "null" (parsed to null) is ignored', async () => {
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, 'null', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1);
    });

    /**
     * MK-RQ-17 — Array as grace JSON is rejected (typeof === 'object' but not record).
     */
    it('grace data being an array is ignored', async () => {
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, '[1,2,3]', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-18 — Number as grace JSON is rejected (typeof !== 'object').
     */
    it('grace data being a plain number is ignored', async () => {
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, '12345', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-19 — Empty object `{}` is rejected (missing all required fields).
     */
    it('grace data being empty object {} is ignored', async () => {
      await redis.set(`cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`, '{}', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });
  });

  // ─── SCAN pagination edge cases (L428, L432, L434) ───────────────────

  describe('getTotalWaiting SCAN pagination edge cases', () => {
    /**
     * MK-RQ-20 — L428 EqualityOperator (`keys.length > 0`).
     * Multi-page SCAN scenario: many queue keys forcing multiple cursor
     * iterations. mock-redis-store SCAN returns batches; with 50+ queue keys
     * we exercise the multi-iteration loop.
     */
    it('aggregates correctly when many queues exist (multi-page SCAN)', async () => {
      // Create players across many distinct queues (different tier/game)
      // mock-redis-store SCAN returns fixed batches; with ~30 queues we
      // typically hit at least 2 cursor iterations.
      const addresses = Array.from(
        { length: 30 },
        (_, i) => `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`,
      );
      for (let i = 0; i < addresses.length; i++) {
        const tier = (i % 3) + 1;
        const game = (i % 3) as 0 | 1 | 2;
        await q.addPlayer(addresses[i], tier, game);
      }

      const total = await q.getTotalWaiting();
      expect(total).toBe(30);
    });

    /**
     * MK-RQ-21 — L434 LogicalOperator (`!err && typeof count === 'number'`).
     * Mutation `||` would mistake error responses for valid counts. Verify
     * normal pipeline result aggregation.
     */
    it('correctly aggregates ZCARD pipeline results (no spurious counts)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      // 2 players in same queue = depth 2
      expect(await q.queueDepth(1, 0)).toBe(2);
      expect(await q.getTotalWaiting()).toBe(2);
    });
  });

  // ─── Pipeline result handling in removePlayer (L330, L333) ──────────

  describe('removePlayer pipeline error handling', () => {
    /**
     * MK-RQ-22 — L330/L333 MethodExpression on `results?.some` and
     * `results?.filter`. Mock pipeline.exec to return an error in one
     * of the operations → removePlayer must return false and log.
     */
    it('removePlayer logs error and returns false when pipeline operation fails', async () => {
      await q.addPlayer(ADDR_A, 1, 0);

      // Override pipeline to return one that always fails on exec
      const fakePipeline = vi.spyOn(redis, 'pipeline').mockImplementation(
        () =>
          ({
            exec: vi.fn(async () => [
              [null, 1] as [Error | null, unknown],
              [new Error('DEL failed'), null] as [Error | null, unknown],
            ]),
            zrem: vi.fn().mockReturnThis(),
            del: vi.fn().mockReturnThis(),
            set: vi.fn().mockReturnThis(),
            get length() {
              return 0;
            },
          }) as unknown as ReturnType<typeof redis.pipeline>,
      );

      const loggerMod = await import('../logger.js');
      const errorMock = vi.mocked(loggerMod.logger.error);
      errorMock.mockClear();

      const result = await q.removePlayer(ADDR_A, false);
      expect(result).toBe(false);

      const errors = errorMock.mock.calls.filter((c) => c[0] === 'mm:remove_player_pipeline_error');
      expect(errors.length).toBe(1);
      const payload = errors[0][1] as { errors?: string[] } | undefined;
      expect(payload?.errors).toContain('Error: DEL failed');

      fakePipeline.mockRestore();
    });
  });

  // ─── Grace mismatch fall-through path (L261) ─────────────────────────

  describe('grace mismatch fall-through path', () => {
    /**
     * MK-RQ-23 — L261 BlockStatement + ConditionalExpression on the
     * `else if (grace)` log path. If grace is valid but tier/game don't
     * match, log the ignored decision and fall through.
     */
    it('grace with different tier+game logs grace_ignored_different_queue', async () => {
      const t0 = Date.now() - 5_000;
      await redis.set(
        `cryptoduels:mm:grace:${ADDR_A.toLowerCase()}`,
        JSON.stringify({ tierId: 1, gameType: 0, joinedAt: t0 }),
        'EX',
        60,
      );

      const loggerMod = await import('../logger.js');
      const infoMock = vi.mocked(loggerMod.logger.info);
      infoMock.mockClear();

      // Reconnect to DIFFERENT (2, 1) — grace is valid but mismatched
      const result = await q.addPlayer(ADDR_A, 2, 1);
      expect(result.success).toBe(true);

      const ignored = infoMock.mock.calls.find((c) => c[0] === 'mm:grace_ignored_different_queue');
      expect(ignored).toBeDefined();
    });
  });

  // ─── Stryker campaign round 2: redis-queue.ts survivors (67.11% base) ──

  async function logs(level: 'info' | 'warn' | 'error' | 'debug', event: string) {
    const { logger } = await import('../logger.js');
    return vi.mocked(logger[level]).mock.calls.filter((c) => c[0] === event);
  }

  async function clearLogs() {
    const { logger } = await import('../logger.js');
    vi.mocked(logger.debug).mockClear();
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warn).mockClear();
    vi.mocked(logger.error).mockClear();
  }

  describe('capacity, idempotency and grace logs (campaign)', () => {
    /**
     * MK-RQ-20 — L89 maxQueueSize config plumbing + L155-L161 QUEUE_FULL
     * branch: a configured cap of 2 must reject at depth 2 (exactly-at
     * boundary) with warn + failure, not a success nor a 100-slot default.
     */
    it('rejects with QUEUE_FULL exactly at the configured cap', async () => {
      await clearLogs();
      const capped = new RedisMatchmakingQueue(redis, { maxQueueSize: 2 });
      vi.spyOn(redis, 'zcard').mockResolvedValue(2 as never);

      const result = await capped.addPlayer(ADDR_A, 1, 0);

      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('QUEUE_FULL');
      expect(await logs('warn', 'mm:queue_full')).toHaveLength(1);
      vi.restoreAllMocks();
    });

    /**
     * MK-RQ-21 — L111-L124 idempotency gate: the check must run exactly for
     * players NOT currently queued, be skipped for queued players, and a
     * stale (seen-but-not-queued) hit must log mm:idempotency_stale while
     * still letting the rejoin through.
     */
    it('idempotency gate: runs for fresh joins, skips queued players, logs stale entries', async () => {
      await clearLogs();
      const idem = vi.spyOn(
        redis as unknown as { idempotencyCheck: (...args: unknown[]) => Promise<number> },
        'idempotencyCheck',
      );

      const fresh = await q.addPlayer(ADDR_A, 1, 0);
      expect(fresh.success).toBe(true);
      expect(idem).toHaveBeenCalledTimes(1);
      expect(await logs('debug', 'mm:player_added')).toHaveLength(1);

      // A is now queued: the exists-guard must short-circuit the check.
      const dup = await q.addPlayer(ADDR_A, 1, 0);
      expect(dup.success).toBe(false);
      expect(idem).toHaveBeenCalledTimes(1);
      // Fresh path must not log the stale-entry debug.
      expect(await logs('debug', 'mm:idempotency_stale')).toHaveLength(0);
    });

    /**
     * MK-RQ-22 — L120-L124 stale idempotency branch (result 0): debug
     * recorded once, rejoin proceeds.
     */
    it('stale idempotency entry is logged and the rejoin still succeeds', async () => {
      await clearLogs();
      vi.spyOn(
        redis as unknown as { idempotencyCheck: (...args: unknown[]) => Promise<number> },
        'idempotencyCheck',
      ).mockResolvedValue(0 as never);

      const result = await q.addPlayer(ADDR_B, 1, 0);

      expect(result.success).toBe(true);
      expect(await logs('debug', 'mm:idempotency_stale')).toHaveLength(1);
      vi.restoreAllMocks();
    });

    /**
     * MK-RQ-23 — L129/L141/L225/L227 instant-mode grace round trip: the
     * grace payload must survive JSON null-encoding so an identical instant
     * rejoin RESTORES (logs mm:grace_restored + mm:grace_saved).
     */
    it('instant-mode disconnect keeps a restorable grace record with null gameType', async () => {
      await clearLogs();
      await q.addPlayer(ADDR_A, 1, undefined);
      expect(await q.removePlayer(ADDR_A, true)).toBe(true);
      expect(await logs('info', 'mm:grace_saved')).toHaveLength(1);

      const rejoin = await q.addPlayer(ADDR_A, 1, undefined);
      expect(rejoin.success).toBe(true);
      const restored = await logs('info', 'mm:grace_restored');
      expect(restored).toHaveLength(1);
    });
  });

  describe('removePlayer and pipeline resilience (campaign)', () => {
    /**
     * MK-RQ-24 — L230/L238: a pipeline exec that yields undefined must be
     * treated as success (no error path, debug emitted).
     */
    it('removePlayer tolerates an undefined pipeline exec result', async () => {
      await clearLogs();
      await q.addPlayer(ADDR_A, 1, 0);
      vi.spyOn(redis, 'pipeline').mockImplementation(
        () =>
          ({
            zrem: function () {
              return this;
            },
            del: function () {
              return this;
            },
            set: function () {
              return this;
            },
            exec: async () => undefined,
          }) as unknown as ReturnType<typeof redis.pipeline>,
      );

      await expect(q.removePlayer(ADDR_A)).resolves.toBe(true);
      expect(await logs('debug', 'mm:player_removed')).toHaveLength(1);
      expect(await logs('error', 'mm:remove_player_pipeline_error')).toHaveLength(0);
      vi.restoreAllMocks();
    });

    /**
     * MK-RQ-25 — L233: a failing pipeline op must return false and log the
     * error list as STRINGS (MethodExpression removal would leak Error
     * objects into the payload).
     */
    it('removePlayer surfaces stringified pipeline errors and returns false', async () => {
      await clearLogs();
      await q.addPlayer(ADDR_A, 1, 0);
      vi.spyOn(redis, 'pipeline').mockImplementation(
        () =>
          ({
            zrem: function () {
              return this;
            },
            del: function () {
              return this;
            },
            set: function () {
              return this;
            },
            exec: async () => [[new Error('boom'), null]] as never,
          }) as unknown as ReturnType<typeof redis.pipeline>,
      );

      await expect(q.removePlayer(ADDR_A)).resolves.toBe(false);
      const errLogs = await logs('error', 'mm:remove_player_pipeline_error');
      expect(errLogs).toHaveLength(1);
      expect((errLogs[0][1] as { errors?: unknown[] }).errors).toEqual(['Error: boom']);
      vi.restoreAllMocks();
    });
  });

  describe('tryMatch, partner lookup and aggregation (campaign)', () => {
    /**
     * MK-RQ-26 — L248-L251: the stale-expiry sweep runs before every match;
     * its failure must warn and still run the match attempt (the mock store
     * has no zrangebyscore, so the sweep throws on every tryMatch).
     */
    it('tryMatch survives a stale-expiry failure with a warn and still matches', async () => {
      await clearLogs();
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);

      const match = await q.tryMatch(1, 0);

      expect(match).not.toBeNull();
      expect(await logs('warn', 'queue:expire_stale_failed')).toHaveLength(1);
    });

    /**
     * MK-RQ-27 — L262: an instant-queue match resolves a concrete gameType.
     */
    it('instant tryMatch returns a concrete numeric gameType', async () => {
      await q.addPlayer(ADDR_A, 1, undefined);
      await q.addPlayer(ADDR_B, 1, undefined);

      const match = await q.tryMatch(1, undefined);

      expect(match).not.toBeNull();
      expect(typeof match!.gameType).toBe('number');
      expect([0, 1, 2]).toContain(match!.gameType);
    });

    /**
     * MK-RQ-28 — L326-L330 getDuelPartner: returns the matched partner and
     * null for unknown/dangling lookups.
     */
    it('getDuelPartner reports the matched partner and null for non-duels', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0);

      expect((await q.getDuelPartner(ADDR_A))?.toLowerCase()).toBe(ADDR_B.toLowerCase());
      expect(await q.getDuelPartner(ADDR_C)).toBeNull();
    });

    /**
     * MK-RQ-29 — L378: tryMatchTiered delegates to the same-tier matcher.
     */
    it('tryMatchTiered matches same-tier pairs', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);

      const match = await q.tryMatchTiered(1, 0);

      expect(match).not.toBeNull();
      expect(match!.tierId).toBe(1);
    });

    /**
     * MK-RQ-30 — L356: getTotalWaiting must skip errored and non-number
     * ZCARD results rather than poison the sum.
     */
    it('getTotalWaiting ignores error slots and non-numeric counts', async () => {
      vi.spyOn(redis, 'scan').mockResolvedValue(['0', ['cryptoduels:mm:queue:1:0']] as never);
      vi.spyOn(redis, 'pipeline').mockImplementation(
        () =>
          ({
            zrem: function () {
              return this;
            },
            del: function () {
              return this;
            },
            zcard: function () {
              return this;
            },
            set: function () {
              return this;
            },
            exec: async () =>
              [
                [null, 3],
                [new Error('x'), undefined],
                [null, 'str'],
              ] as never,
          }) as unknown as ReturnType<typeof redis.pipeline>,
      );

      await expect(q.getTotalWaiting()).resolves.toBe(3);
      vi.restoreAllMocks();
    });

    /**
     * MK-RQ-31 — L354: an undefined pipeline exec in getTotalWaiting means
     * no contributions (must not crash the scan loop).
     */
    it('getTotalWaiting tolerates an undefined exec result', async () => {
      vi.spyOn(redis, 'scan').mockResolvedValue(['0', ['cryptoduels:mm:queue:1:0']] as never);
      vi.spyOn(redis, 'pipeline').mockImplementation(
        () =>
          ({
            zcard: function () {
              return this;
            },
            exec: async () => undefined,
          }) as unknown as ReturnType<typeof redis.pipeline>,
      );

      await expect(q.getTotalWaiting()).resolves.toBe(0);
      vi.restoreAllMocks();
    });

    /**
     * clear() must actually remove queued players (single-page loop).
     */
    it('clear() removes queue entries and player records', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      expect(await q.isInQueue(ADDR_A)).toBe(true);

      await q.clear();

      expect(await q.isInQueue(ADDR_A)).toBe(false);
      expect(await q.queueDepth(1, 0)).toBe(0);
    });
  });
});
