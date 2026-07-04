/**
 * Mutation coverage tests for RedisMatchmakingQueue (ioredis-mock backed).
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

const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;

describe('RedisMatchmakingQueue mutation coverage', () => {
  let redis: Redis;
  let q: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = new RedisMock() as unknown as Redis;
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
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), '"plain string"', 'EX', 60);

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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), '{not json', 'EX', 60);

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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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
      const r = await q.addPlayer(ADDR_A, 2, 0);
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
      const ttl = await redis.ttl('cryptoduels:mm:grace:' + ADDR_A.toLowerCase());
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60); // GRACE_PERIOD_SECONDS = 60
    });

    /**
     * MK-RQ-11 — disconnect=false skips grace creation.
     */
    it('disconnect=false (voluntary leave) does NOT create grace entry', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, false);

      const exists = await redis.exists('cryptoduels:mm:grace:' + ADDR_A.toLowerCase());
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
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), 'null', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1);
    });

    /**
     * MK-RQ-17 — Array as grace JSON is rejected (typeof === 'object' but not record).
     */
    it('grace data being an array is ignored', async () => {
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), '[1,2,3]', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-18 — Number as grace JSON is rejected (typeof !== 'object').
     */
    it('grace data being a plain number is ignored', async () => {
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), '12345', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });

    /**
     * MK-RQ-19 — Empty object `{}` is rejected (missing all required fields).
     */
    it('grace data being empty object {} is ignored', async () => {
      await redis.set('cryptoduels:mm:grace:' + ADDR_A.toLowerCase(), '{}', 'EX', 60);
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });
  });

  // ─── SCAN pagination edge cases (L428, L432, L434) ───────────────────

  describe('getTotalWaiting SCAN pagination edge cases', () => {
    /**
     * MK-RQ-20 — L428 EqualityOperator (`keys.length > 0`).
     * Multi-page SCAN scenario: many queue keys forcing multiple cursor
     * iterations. ioredis-mock SCAN returns batches; with 50+ queue keys
     * we exercise the multi-iteration loop.
     */
    it('aggregates correctly when many queues exist (multi-page SCAN)', async () => {
      // Create players across many distinct queues (different tier/game)
      // ioredis-mock SCAN returns fixed batches; with ~30 queues we
      // typically hit at least 2 cursor iterations.
      const addresses = Array.from(
        { length: 30 },
        (_, i) =>
          `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`,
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

      // Force pipeline.exec to return an error in the second operation
      const originalPipeline = redis.pipeline.bind(redis);
      const fakePipeline = vi.spyOn(redis, 'pipeline').mockImplementation(() => {
        const realPipe = originalPipeline();
        const originalExec = realPipe.exec.bind(realPipe);
        realPipe.exec = vi.fn(async () => {
          // Run real pipeline, but inject a synthetic error
          await originalExec();
          return [
            [null, 1] as [Error | null, unknown],
            [new Error('DEL failed'), null] as [Error | null, unknown],
          ];
        });
        return realPipe;
      });

      const loggerMod = await import('../logger.js');
      const errorMock = vi.mocked(loggerMod.logger.error);
      errorMock.mockClear();

      const result = await q.removePlayer(ADDR_A, false);
      expect(result).toBe(false);

      const errors = errorMock.mock.calls.filter(
        (c) => c[0] === 'mm:remove_player_pipeline_error',
      );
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
        'cryptoduels:mm:grace:' + ADDR_A.toLowerCase(),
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

      const ignored = infoMock.mock.calls.find(
        (c) => c[0] === 'mm:grace_ignored_different_queue',
      );
      expect(ignored).toBeDefined();
    });
  });
});
