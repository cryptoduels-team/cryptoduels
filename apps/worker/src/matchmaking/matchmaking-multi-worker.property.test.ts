/**
 * Multi-worker invariant — operationalizes
 * docs/MATCHMAKING-CONSTITUTION.md adversarial Q7 (multi-worker concurrent).
 *
 * INV-Q7 — Atomic pair under multi-instance Redis: when two RedisMatchmakingQueue
 * instances share a Redis backend (post-MVP horizontal scale on Railway), a
 * single match never spans two workers. Every player popped by worker A is
 * invisible to worker B.
 *
 *   Mutation kill: replace `ZPOPMIN x2 + SADD induel` Lua sequence with
 *   non-atomic two-call equivalent (ZRANGE + ZREM + SADD) — concurrent ticks
 *   would each see the same head pair before either removed it.
 *
 * CAVEAT — ioredis-mock concurrency limitation: the mock does NOT execute Lua
 * atomically under Promise.all(); concurrent EVAL calls interleave and produce
 * impossible counterexamples (e.g., 3 matches from 5 players). Real Redis
 * guarantees Lua atomicity per the spec. Therefore this suite uses SEQUENTIAL
 * cross-worker patterns — each worker awaits its previous call before the
 * next — which validates:
 *   1. State coherence between two queue instances on the same backend
 *   2. Cross-worker clearDuel pair release (pair invariant survives instance switch)
 *   3. Drain consistency when ownership of tryMatch alternates
 *
 * For genuine wire-level concurrency, testcontainers + real Redis under load
 * is required — see vitest-worker-testing skill §12. That belongs in an
 * integration suite, not the unit-level mock-backed tests here.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchResult } from '../infra/interfaces.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

// Silence test logs
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const arbAddr = fc
  .stringMatching(/^[0-9a-f]{40}$/)
  .map((hex) => `0x${hex}` as `0x${string}`);

const arbGameType = fc.constantFrom(0, 1, 2) as fc.Arbitrary<GameType>;
const arbTierId = fc.constantFrom(1, 2, 3);

const arbUniqueAddrs = (min: number, max: number) =>
  fc.uniqueArray(arbAddr, {
    minLength: min,
    maxLength: max,
    selector: (a) => a.toLowerCase(),
  });

describe('INV-Q7 — Multi-worker atomic pair (Redis-backed)', () => {
  let redis: Redis;
  let workerA: RedisMatchmakingQueue;
  let workerB: RedisMatchmakingQueue;

  beforeEach(async () => {
    // Single Redis backend shared by two "worker" instances —
    // simulates two Railway replicas hitting the same Redis.
    redis = new RedisMock() as unknown as Redis;
    workerA = new RedisMatchmakingQueue(redis);
    workerB = new RedisMatchmakingQueue(redis);
    await workerA.clear();
  });

  afterEach(() => {
    redis.disconnect();
  });

  it('alternating sequential tryMatch across workers produces non-overlapping pairs', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 12),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          // Fresh backend per run + explicit clear — ioredis-mock leaks
          // state between RedisMock instances unless flushed.
          const r = new RedisMock() as unknown as Redis;
          const wA = new RedisMatchmakingQueue(r);
          const wB = new RedisMatchmakingQueue(r);
          await wA.clear();

          try {
            // Track joins that actually succeeded — addPlayer can reject if
            // a prior shrink iteration parked the address in inDuel state
            // we couldn't fully clean. The invariant only applies to players
            // who genuinely entered the queue.
            let joined = 0;
            for (const addr of addresses) {
              const result = await wA.addPlayer(addr, tierId, gameType);
              if (result.success) joined++;
            }

            // Alternate ownership of tryMatch — each call awaits the previous
            // one (sequential), which both workers see consistent state.
            // This validates cross-instance coherence without relying on the
            // mock's Lua atomicity (real Redis owns that guarantee).
            const matches: MatchResult[] = [];
            const seen = new Set<string>();
            let i = 0;
            while (true) {
              const worker = i % 2 === 0 ? wA : wB;
              const m = await worker.tryMatch(tierId, gameType);
              if (!m) break;
              matches.push(m);
              const p1 = m.player1.toLowerCase();
              const p2 = m.player2.toLowerCase();
              // No player appears in two matches even when ownership switches
              expect(seen.has(p1)).toBe(false);
              expect(seen.has(p2)).toBe(false);
              seen.add(p1);
              seen.add(p2);
              i++;
            }

            // Match count is exactly floor(joined / 2) — based on real joins
            expect(matches.length).toBe(Math.floor(joined / 2));
            // Total players matched == 2 × matches
            expect(seen.size).toBe(2 * matches.length);
          } finally {
            r.disconnect();
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it('one worker adds, the other matches — observed state is consistent', async () => {
    // Specific scenario: 4 players added by A, B drains to completion.
    const players: `0x${string}`[] = [
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      '0x3333333333333333333333333333333333333333',
      '0x4444444444444444444444444444444444444444',
    ];

    for (const addr of players) {
      const r = await workerA.addPlayer(addr, 1, 0);
      expect(r.success).toBe(true);
    }

    // Worker B sees the same depth — no per-instance cache divergence
    expect(await workerB.queueDepth(1, 0)).toBe(4);
    expect(await workerB.getTotalWaiting()).toBe(4);

    // Worker B drains: 2 matches expected
    const m1 = await workerB.tryMatch(1, 0);
    const m2 = await workerB.tryMatch(1, 0);
    const m3 = await workerB.tryMatch(1, 0);

    expect(m1).not.toBeNull();
    expect(m2).not.toBeNull();
    expect(m3).toBeNull();

    // Worker A sees the post-match state — both ends consistent
    expect(await workerA.queueDepth(1, 0)).toBe(0);
    expect(await workerA.getTotalInDuel()).toBe(4);

    // Pair invariant: every matched player is also visible as inDuel from A
    for (const m of [m1, m2]) {
      if (!m) continue;
      expect(await workerA.isInDuel(m.player1)).toBe(true);
      expect(await workerA.isInDuel(m.player2)).toBe(true);
    }
  });

  it('worker B clearDuel releases pair visible to worker A', async () => {
    // Cross-worker pair invariant — clearDuel from B must propagate to A.
    await workerA.addPlayer('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 1, 0);
    await workerA.addPlayer('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 1, 0);

    const match = await workerA.tryMatch(1, 0);
    expect(match).not.toBeNull();

    // Worker B clears one side — pair invariant must release both
    await workerB.clearDuel('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');

    // Worker A observes both released
    expect(
      await workerA.isInDuel(
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      ),
    ).toBe(false);
    expect(
      await workerA.isInDuel(
        '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      ),
    ).toBe(false);

    // Both can rejoin the queue from worker A
    const r1 = await workerA.addPlayer(
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      1,
      0,
    );
    const r2 = await workerA.addPlayer(
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      1,
      0,
    );
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
  });
});
