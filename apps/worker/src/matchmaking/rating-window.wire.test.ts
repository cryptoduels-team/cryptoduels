/**
 * Dynamic rating window — pairing selection inside `atomic-pair.lua`
 * (lichess-pool-study §5; ODD `dynamic-rating-windows` T1/T2).
 *
 * Contract under test:
 *  - The window lives INSIDE the existing per-tier+game ZSET (one ZSET key =
 *    one stake — tier crossing stays impossible by construction).
 *  - The ZSET score stays FIFO-ordered `joinedAt`; the rating is read from the
 *    player hash (`HGET rating`; missing → 1500), never from the score.
 *  - The anchor (oldest member) widens its window by
 *    `min(WIDEN_CAP, waitSec × WIDEN_RATE)`; the newcomer never widens.
 *  - Special caps (lichess §5.4): anchor rating < 1000 → ±100; anchor with
 *    ≥ 2 `queue:timeout` in the 24 h counter key → ±150.
 *  - `WIDEN_CAP=0` kill switch → observably identical to today's pure FIFO.
 *  - The max-wait sweeper stays orthogonal: it expires by `joinedAt`, the
 *    window never resurrects a stale entry, and the sweep records the
 *    timeout in the bad-behavior counter.
 *
 * Wire tier on purpose: the selection runs in the real Lua script against a
 * real Redis (DB 15), exactly as production executes it.
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { PLAYER_KEY, QUEUE_KEY } from './redis-queue-keys.js';
import { addrAAA, addrBBB, addrCCC } from './test-addresses.js';

const available = await probeWireRedis();

describe.skipIf(!available)('dynamic rating window (wire)', () => {
  const wire = useWireRedis();
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  const TIER = 1;
  const GAME = 0;
  const QKEY = QUEUE_KEY(TIER, GAME);

  // `cryptoduels:mm:timeout:{addr}` — the 24 h bad-behavior counter
  // (TIMEOUT_COUNTER_KEY). Inlined like the queue literals used by the
  // neighbouring wire tests.
  const timeoutCounterKey = (addr: string) => `cryptoduels:mm:timeout:${addr}`;

  /**
   * Seed a queue member with an exact rating and wait age (bypasses Date.now()).
   *
   * `tierId` must match the queue key — `tryMatch` sweeps entries older than
   * `QUEUE_TIMEOUT_S[tierId]` (30 s for tier 1, 120 s for tier 50), so the
   * tests that backdate an anchor past 30 s run on tier 50.
   */
  async function enqueue(
    queueKey: string,
    addr: string,
    rating: number,
    ageMs: number,
    tierId: number = TIER,
  ): Promise<void> {
    const joinedAt = Date.now() - ageMs;
    await redis.zadd(queueKey, joinedAt, addr);
    await redis.hset(PLAYER_KEY(addr), {
      tierId: String(tierId),
      gameType: '0',
      joinedAt: String(joinedAt),
      rating: String(rating),
    });
    await redis.pexpire(PLAYER_KEY(addr), 600_000);
  }

  beforeEach(async () => {
    redis = wire();
    queue = new RedisMatchmakingQueue(redis);
  });

  // ── (a) window filter ──────────────────────────────────────────────

  describe('window filter', () => {
    it('WF.1 — pairs the oldest in-window candidate and leaves out-of-window candidates queued', async () => {
      // 29 s keeps the anchor inside tier 1's 30 s sweeper window.
      await enqueue(QKEY, addrAAA, 1500, 29_000); // anchor: widen ≈ 58 (29 s × 2 pts/s)
      await enqueue(QKEY, addrBBB, 1620, 10_000); // Δ120 — beyond the window
      await enqueue(QKEY, addrCCC, 1540, 2_000); // Δ40 — inside the window
      const bbbBefore = await redis.zscore(QKEY, addrBBB);

      const match = await queue.tryMatch(TIER, GAME);

      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrCCC);
      // The out-of-window candidate keeps its FIFO position, untouched.
      expect(await redis.zscore(QKEY, addrBBB)).toBe(bbbBefore);
      expect(await queue.isInDuel(addrBBB)).toBe(false);
    });

    it('WF.2 — nobody in the window: the anchor is re-added with its original score', async () => {
      await enqueue(QKEY, addrAAA, 1500, 29_000);
      await enqueue(QKEY, addrBBB, 1900, 10_000); // Δ400 — beyond the cap
      const aaaBefore = await redis.zscore(QKEY, addrAAA);

      expect(await queue.tryMatch(TIER, GAME)).toBeNull();

      expect(await redis.zcard(QKEY)).toBe(2);
      expect(await redis.zscore(QKEY, addrAAA)).toBe(aaaBefore);
      expect(await queue.isInDuel(addrAAA)).toBe(false);
      expect(await queue.isInDuel(addrBBB)).toBe(false);
    });
  });

  // ── (b) widen formula pin: min(WIDEN_CAP, waitSec × RATE) ─────────

  describe('widen formula pin', () => {
    it('WF.3 — RATE: waitSec × RATE is the widening (5 pts/s over 20 s = 100 pts)', async () => {
      const qRate5 = new RedisMatchmakingQueue(redis, { widenRate: 5 });
      await enqueue(QKEY, addrAAA, 1500, 20_000); // widen = min(300, 20×5) = 100
      await enqueue(QKEY, addrBBB, 1620, 5_000); // Δ120 > 100
      await enqueue(QKEY, addrCCC, 1590, 1_000); // Δ90 ≤ 100

      const match = await qRate5.tryMatch(TIER, GAME);

      // With RATE=2 (the default) the window is only 40 pts: neither
      // candidate fits and the pair never forms — mutating RATE breaks this.
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrCCC);
    });

    it('WF.4 — CAP: widening is capped at WIDEN_CAP even when the formula gives more', async () => {
      // Tier 50 (120 s sweep): waitSec ≈ 40 × 10 pts/s = 400 pts; the cap
      // must hold the widening at 300.
      const qCap = new RedisMatchmakingQueue(redis, { widenRate: 10 });
      const Q50 = QUEUE_KEY(50, GAME);
      await enqueue(Q50, addrAAA, 1500, 40_000, 50);
      await enqueue(Q50, addrBBB, 1810, 35_000, 50); // Δ310 > 300
      await enqueue(Q50, addrCCC, 1790, 30_000, 50); // Δ290 ≤ 300

      const match = await qCap.tryMatch(50, GAME);

      // A wider cap (e.g. 400) would accept B first — mutating WIDEN_CAP
      // breaks this.
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrCCC);
    });

    it('WF.5 — anchor below ELO-1000: effective cap is 100 pts (lichess §5.4)', async () => {
      const Q50 = QUEUE_KEY(50, GAME);
      // Tier 50 (120 s sweep): waitSec ≈ 100 → formula 200 → capped at 100.
      await enqueue(Q50, addrAAA, 900, 100_000, 50);
      await enqueue(Q50, addrBBB, 1050, 90_000, 50); // Δ150 > 100
      await enqueue(Q50, addrCCC, 980, 80_000, 50); // Δ80 ≤ 100

      const match = await queue.tryMatch(50, GAME);

      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrCCC);
    });

    it('WF.6 — anchor with ≥ 2 timeouts in 24 h: effective cap is 150 pts', async () => {
      const Q50 = QUEUE_KEY(50, GAME);
      // Tier 50 (120 s sweep): waitSec ≈ 100 → formula 200, normal cap 300.
      await enqueue(Q50, addrAAA, 1500, 100_000, 50);
      await redis.set(timeoutCounterKey(addrAAA), '2');
      await enqueue(Q50, addrBBB, 1680, 90_000, 50); // Δ180 > 150
      await enqueue(Q50, addrCCC, 1620, 80_000, 50); // Δ120 ≤ 150

      const match = await queue.tryMatch(50, GAME);

      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrCCC);
    });

    it('WF.7 — same shape without the counter: the 300 cap admits the Δ180 candidate', async () => {
      const Q50 = QUEUE_KEY(50, GAME);
      // waitSec ≈ 100 → formula 200 ≤ 300 → B (Δ180) is inside the window.
      await enqueue(Q50, addrAAA, 1500, 100_000, 50);
      await enqueue(Q50, addrBBB, 1680, 90_000, 50); // Δ180 ≤ 200
      await enqueue(Q50, addrCCC, 1620, 80_000, 50);

      const match = await queue.tryMatch(50, GAME);

      // Proves the WF.6 shrink is caused by the counter, not by the window.
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrBBB);
    });
  });

  // ── (c) kill switch: WIDEN_CAP=0 ≡ today's pure FIFO ──────────────

  describe('kill switch (WIDEN_CAP=0)', () => {
    it('KS.1 — cap 0 via config pairs beyond any window (pure FIFO)', async () => {
      const q0 = new RedisMatchmakingQueue(redis, { widenCap: 0 });
      await enqueue(QKEY, addrAAA, 1500, 29_000);
      await enqueue(QKEY, addrBBB, 1900, 10_000); // Δ400 — beyond any window

      const match = await q0.tryMatch(TIER, GAME);

      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrBBB);
    });

    it('KS.2 — cap 0 via env (MM_WIDEN_CAP=0) is observably identical to pure FIFO', async () => {
      vi.stubEnv('MM_WIDEN_CAP', '0');
      try {
        // Constructor reads the env default — the "test copy with WIDEN_CAP
        // flipped to 0" check: the queue must behave exactly like today's
        // pure-FIFO pairing.
        const qEnv = new RedisMatchmakingQueue(redis);
        await enqueue(QKEY, addrAAA, 1500, 29_000);
        await enqueue(QKEY, addrBBB, 1900, 10_000);

        const match = await qEnv.tryMatch(TIER, GAME);

        expect(match).not.toBeNull();
        expect(match!.player1).toBe(addrAAA);
        expect(match!.player2).toBe(addrBBB);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('KS.3 — lone anchor under the kill switch is preserved with its original score', async () => {
      const q0 = new RedisMatchmakingQueue(redis, { widenCap: 0 });
      await enqueue(QKEY, addrAAA, 1500, 29_000);
      const aaaBefore = await redis.zscore(QKEY, addrAAA);

      expect(await q0.tryMatch(TIER, GAME)).toBeNull();

      expect(await redis.zscore(QKEY, addrAAA)).toBe(aaaBefore);
    });
  });

  // ── (d) tier crossing is impossible by construction ───────────────

  describe('tier crossing', () => {
    it('TC.1 — an in-window candidate in ANOTHER tier key is never pulled in', async () => {
      const Q2 = QUEUE_KEY(2, GAME);
      await enqueue(QKEY, addrAAA, 1500, 29_000);
      await enqueue(Q2, addrBBB, 1510, 2_000, 2); // Δ10 — inside any window, wrong ZSET
      const aBefore = await redis.zscore(QKEY, addrAAA);
      const bBefore = await redis.zscore(Q2, addrBBB);

      expect(await queue.tryMatch(TIER, GAME)).toBeNull();
      expect(await queue.tryMatch(2, GAME)).toBeNull();

      // Both queues untouched: the window filters inside one key only.
      expect(await redis.zcard(QKEY)).toBe(1);
      expect(await redis.zcard(Q2)).toBe(1);
      expect(await redis.zscore(QKEY, addrAAA)).toBe(aBefore);
      expect(await redis.zscore(Q2, addrBBB)).toBe(bBefore);
      expect(await queue.isInDuel(addrAAA)).toBe(false);
      expect(await queue.isInDuel(addrBBB)).toBe(false);
    });
  });

  // ── (e) max-wait sweeper interaction (lichess §5.4) ───────────────

  describe('sweeper interaction', () => {
    it('SW.1 — the window never keeps a stale entry alive: the sweep still expires it', async () => {
      // Tier 1 timeout is 30 s (QUEUE_TIMEOUT_S): A is stale. The widening
      // makes pairing LESS likely to lose players to the timeout, but the
      // timeout stays the liveness guarantee — orthogonal mechanisms.
      await enqueue(QKEY, addrAAA, 1500, 70_000);
      await enqueue(QKEY, addrBBB, 1900, 5_000);
      const bbbBefore = await redis.zscore(QKEY, addrBBB);

      expect(await queue.tryMatch(TIER, GAME)).toBeNull();

      expect(await redis.zcard(QKEY)).toBe(1); // A expired by the sweep
      expect(await redis.zscore(QKEY, addrBBB)).toBe(bbbBefore);
      // The sweep records the timeout in the 24 h bad-behavior counter.
      expect(await redis.get(timeoutCounterKey(addrAAA))).toBe('1');
      expect(await queue.isInQueue(addrAAA)).toBe(false);
    });

    it('SW.2 — a grace rejoin keeps the window widening from the original joinedAt', async () => {
      await queue.addPlayer(addrAAA, TIER, GAME);
      const aged = Date.now() - 25_000;
      await redis.zadd(QKEY, aged, addrAAA); // backdate the queue position
      await redis.hset(PLAYER_KEY(addrAAA), 'joinedAt', String(aged));

      await queue.removePlayer(addrAAA, true); // disconnect → 15 s grace
      const rejoin = await queue.addPlayer(addrAAA, TIER, GAME);
      expect(rejoin.success).toBe(true);
      // Grace restored the ORIGINAL joinedAt — no changes needed (§5.4).
      expect(Number(await redis.zscore(QKEY, addrAAA))).toBe(aged);

      await enqueue(QKEY, addrBBB, 1545, 1_000); // Δ45 ≤ ≈50 (25 s × 2)
      const match = await queue.tryMatch(TIER, GAME);

      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrBBB);
    });
  });

  // ── rating source: the player hash, never the ZSET score ──────────

  describe('rating source (player hash)', () => {
    it('RS.1 — addPlayer persists the injected rating into the player hash', async () => {
      const qSrc = new RedisMatchmakingQueue(redis, {
        ratingSource: async (addr: string) => (addr === addrAAA ? 1750 : undefined),
      });

      const res = await qSrc.addPlayer(addrAAA, TIER, GAME);

      expect(res.success).toBe(true);
      expect(await redis.hget(PLAYER_KEY(addrAAA), 'rating')).toBe('1750');
    });

    it('RS.2 — the pairing reads the hash rating (fallback 1500), not the queue score', async () => {
      const qSrc = new RedisMatchmakingQueue(redis); // no ratingSource → no rating field
      await qSrc.addPlayer(addrAAA, TIER, GAME);
      const aged = Date.now() - 29_000;
      await redis.zadd(QKEY, aged, addrAAA); // ZSET scores now differ by ~29 s
      await redis.hset(PLAYER_KEY(addrAAA), 'joinedAt', String(aged));
      await qSrc.addPlayer(addrBBB, TIER, GAME); // B joined now

      const match = await qSrc.tryMatch(TIER, GAME);

      // Neither player has a rating field → both fall back to 1500 → Δ0 →
      // they pair even though the ZSET scores differ by ~29 s. If the
      // window read the score as the rating, the Δ would be huge and no
      // pair would form.
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(addrAAA);
      expect(match!.player2).toBe(addrBBB);
    });

    it('RS.3 — a failing ratingSource must not block the join', async () => {
      const qSrc = new RedisMatchmakingQueue(redis, {
        ratingSource: async () => {
          throw new Error('rating store down');
        },
      });

      const res = await qSrc.addPlayer(addrAAA, TIER, GAME);

      expect(res.success).toBe(true);
      expect(await redis.hget(PLAYER_KEY(addrAAA), 'rating')).toBeNull();
    });
  });
});
