/**
 * ELO rating engine — pure formula + Redis-backed store.
 *
 * v1 ships plain ELO (odd/tasks/elo-rating-engine.md S2 decision):
 *   - expected(ra, rb) = 1 / (1 + 10^((rb - ra) / 400))
 *   - Δ = round(K * (scoreA - expected)) — rounded ONCE and shared, so the
 *     update is zero-sum by construction (winner gain + loser loss = 0 until
 *     a bound clamp trips);
 *   - K = 32 (standard full K-factor for rated play; small enough that one
 *     duel of skill games moves a rating ≤32 pts, large enough that a
 *     consistent 10-game winning streak of upsets moves ~200 pts — the
 *     window's ±300 widen cap then means something against real history);
 *   - new players start at 1500, the same fallback the pairing window Lua
 *     already applies to a missing `rating` field (atomic-pair.lua
 *     RATING_FALLBACK) — an unknown player is indistinguishable from a
 *     never-rated one, so the window stays inert for them by construction;
 *   - draw = 0.5 score.
 *
 * Why not Glicko-2 now (S2 upgrade cost, recorded): Glicko-2 adds
 * rating-deviation (RD) + volatility per player and a time-based RD growth —
 * state that must live next to the rating (a hash field per player), a
 * periodic decay pass (players' RDs inflate while idle, like lichess'
 * periodsPerDay 0.21436), and the pool would want the RD-adjusted join
 * rating (lichess toJoinRating) rather than the raw rating. v1 payoff of
 * Glicko-2 — a provisional player (few games) gets a wider effective window
 * — can already be approximated by the wait-based widening itself; and a
 * player with 1–2 games at K=32 has a rating that is still moving ±16–32
 * per duel, which is the honest signal until history exists.
 * Upgrade cost when justified: (a) extend the player rating hash with
 * `rd` (and later `volatility`) fields — additive, no key rework; (b)
 * replace `updateRatings` with the Glicko-2 recurrence (the pure function
 * boundary is already isolated, callers untouched); (c) add a decay pass
 * (RD growth for idle players) — the one new moving part, a scheduled job
 * or lazy decay-on-settle; (d) expose RD to the window as a second input
 * (the ratingSource contract becomes rating + RD, a signature change on the
 * queue config — that is the part that costs, it touches matchmaking/).
 *
 * The store lives in `cryptoduels:rating:{addr}` (durable, no TTL — a rating
 * is history, not queue state). It deliberately does NOT write
 * `mm:player:{addr}.rating`: that field is ephemeral (600 s TTL, deleted
 * on match/queue exit) and is only a transport copy the join path makes so
 * the pairing Lua can read it.
 */

import { normalizeAddress } from '@cryptoduels/shared/validation/normalize-address';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

/** Standard ELO full K-factor for rated play (documented above). */
export const K_FACTOR = 32;

/** New players start here — identical to the window's Lua fallback. */
export const DEFAULT_RATING = 1500;

/** Rating bounds. No conservation beyond them — clamps are where zero-sum breaks. */
export const MIN_RATING = 100;
export const MAX_RATING = 3000;

/** Score of player A in the duel: 1 win, 0 loss, 0.5 draw. */
export type DuelScore = 0 | 0.5 | 1;

/**
 * Expected score of `ra` against `rb` under standard ELO.
 * Pure, deterministic, no I/O.
 */
export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}

/**
 * Update both ratings after one duel.
 *
 * `score` is player A's score (0 loss, 0.5 draw, 1 win). The rounded Δ is
 * computed once and shared (A +Δ, B −Δ), which is what makes the update
 * zero-sum: ra2 + rb2 === ra + rb, except when a bound clamp trips.
 */
export function updateRatings(ra: number, rb: number, score: number): { ra2: number; rb2: number } {
  const delta = Math.round(K_FACTOR * (score - expectedScore(ra, rb)));
  return {
    ra2: clamp(ra + delta),
    rb2: clamp(rb - delta),
  };
}

function clamp(rating: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(rating)));
}

/**
 * The settle hook the duel resolution paths call. Best-effort by contract:
 * implementations MUST catch every error (a failing rating update never
 * fails a settlement — same contract as the queue's ratingSource hook).
 *
 * `winner` is the on-chain winner; the hook derives the loser. `isSkill`
 * tells the hook owner which duels actually settle — instant (chance) games
 * resolve via VRF seed and are out of v1 scope (global per-player rating is
 * fed only by skill duels, which are the only games with a real win/loss).
 */
export type RatingSettleHook = (
  playerA: `0x${string}`,
  playerB: `0x${string}`,
  winner: `0x${string}`,
  opts: { readonly isSkill: boolean; readonly duelId: string },
) => Promise<void>;

/** The read-side shape the matchmaking queue's ratingSource hook expects. */
export type RatingSource = (address: string) => Promise<number | undefined>;

/** Rating key — durable per-player history (no TTL). */
export const RATING_KEY_PREFIX = 'cryptoduels:rating:';
export const ratingKey = (address: string): string =>
  `${RATING_KEY_PREFIX}${normalizeAddress(address as `0x${string}`)}`;

/**
 * Per-duel applied marker (JD-K-003, ADR-0019 multi-instance): a DuelResolved
 * event can be processed by more than one worker instance — the per-process
 * dedup is not enough. The first instance to claim `rating:applied:{duelId}`
 * (NX) applies the delta; the rest log and skip. 30-day TTL — any replay or
 * restart settling this duel lands long inside it, and a lost rating update
 * self-heals on the next duel while a doubled one never does.
 */
export const RATING_APPLIED_KEY_PREFIX = 'cryptoduels:rating:applied:';
export const ratingAppliedKey = (duelId: string): string => `${RATING_APPLIED_KEY_PREFIX}${duelId}`;
/** 30 days. */
export const RATING_APPLIED_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Redis-backed rating store: the durable rating hash + the two adapters the
 * rest of the worker consumes (ratingSource for the join path,
 * updateAfterSettle for the settlement hook).
 */
export class RedisRatingStore {
  constructor(
    private readonly redis: Redis,
    /** Injectable for tests (house pattern, SettlementControllerDeps.logger). */
    private readonly log: Pick<typeof logger, 'info' | 'warn' | 'error'> = logger,
  ) {}

  /**
   * Rating source for the queue: the stored integer rating, or undefined for
   * a player with no history. Best-effort — any failure (including a
   * corrupt value) yields undefined so the window falls back to 1500 and
   * the join is never blocked.
   */
  readonly ratingSource: RatingSource = async (address: string) => {
    const addr = normalizeAddress(address as `0x${string}`);
    try {
      const raw = await this.redis.hget(ratingKey(addr), 'rating');
      if (raw === null) return undefined;
      const rating = Number(raw);
      if (!Number.isFinite(rating)) {
        this.log.warn('rating:corrupt_value', { address: addr, raw });
        return undefined;
      }
      return Math.round(rating);
    } catch (err) {
      this.log.warn('rating:read_failed', {
        address: addr,
        error: err instanceof Error ? err.message : String(err),
      });
      return undefined;
    }
  };

  /**
   * Best-effort rating update after a duel settles. Never throws: a Redis
   * failure logs and returns, because it must not fail the settlement that
   * triggered it. Draws pass score 0.5; instant games are skipped by the
   * hook owner (isSkill) but the store also treats winner===loser as a no-op
   * in case one slips through with an unattributed winner.
   *
   * `duelId` provides per-duel idempotency across worker instances (ADR-0019):
   * the applied marker is claimed atomically before the write; a second
   * instance processing the same DuelResolved finds it claimed and skips.
   */
  async updateAfterSettle(
    duelId: string,
    playerA: `0x${string}`,
    playerB: `0x${string}`,
    winner: `0x${string}`,
  ): Promise<void> {
    const a = normalizeAddress(playerA);
    const b = normalizeAddress(playerB);
    const w = normalizeAddress(winner);
    try {
      // Unattributable winner (unknown duel / placeholder zero-address
      // resolve from reconcile) → do not invent a result.
      if (w !== a && w !== b) return;
      // Skill "draws" (SkillDuelDrawDecided) are settled on-chain via VRF and
      // always carry a winner — the hook always receives a decisive result,
      // so the score is derived from the winner, never passed in.
      const score: DuelScore = w === a ? 1 : 0;

      // Read with provenance: a player whose read had to fall back to 1500
      // (Redis blip, corrupt value) must not become the baseline of a durable
      // write — that would permanently overwrite their true rating with the
      // fallback. A lost update degrades; a corrupted overwrite destroys.
      const [ra, raFresh] = await this.readRatingTracked(a);
      const [rb, rbFresh] = await this.readRatingTracked(b);
      if (!raFresh || !rbFresh) {
        this.log.warn('rating:update_skipped', {
          action: 'rating_update',
          duelId,
          playerA: a,
          playerB: b,
          winner: w,
          reason: 'stale_read_baseline',
          note: 'A rating read fell back to the default; skipping the write so the fallback never becomes a durable rating',
        });
        return;
      }
      // Per-duel idempotency claim (JD-K-003): atomic NX — the loser of the
      // race (another worker instance) applies nothing. Claimed AFTER the
      // read guards so a transient read failure does not burn the marker and
      // silently drop the duel's rating forever.
      const claimed = await this.redis.set(
        ratingAppliedKey(duelId),
        '1',
        'EX',
        RATING_APPLIED_TTL_SECONDS,
        'NX',
      );
      if (claimed === null) {
        this.log.info('rating:already_applied', {
          action: 'rating_update',
          duelId,
          playerA: a,
          playerB: b,
          winner: w,
          note: 'Another instance already applied this duel\u2019s rating — per-duel idempotency marker was set',
        });
        return;
      }
      const { ra2, rb2 } = updateRatings(ra, rb, score);

      const pipeline = this.redis.pipeline();
      pipeline.hset(ratingKey(a), 'rating', String(ra2));
      pipeline.hset(ratingKey(b), 'rating', String(rb2));
      const results = await pipeline.exec();
      // ioredis resolves exec() with per-command [err, result] tuples — a
      // partial write does NOT reject. Log the failure instead of reporting a
      // success that breaks the zero-sum invariant.
      const failed = (results ?? []).filter(([err]) => err !== null).length;
      if (failed > 0) {
        this.log.warn('rating:partial_update', {
          action: 'rating_update',
          duelId,
          playerA: a,
          playerB: b,
          winner: w,
          failed,
          note: 'One HSET of the zero-sum pair failed; the invariant is broken until the next update',
        });
        return;
      }

      this.log.info('rating:updated', {
        action: 'rating_update',
        duelId,
        playerA: a,
        playerB: b,
        winner: w,
        ra,
        rb,
        ra2,
        rb2,
        score,
      });
    } catch (err) {
      this.log.warn('rating:update_failed', {
        action: 'rating_update',
        duelId,
        playerA: a,
        playerB: b,
        winner: w,
        error: err instanceof Error ? err.message : String(err),
        note: 'Best-effort: a failing rating update never fails the settlement',
      });
    }
  }

  /**
   * Read a player's rating AND whether it came from durable storage. The
   * fallback paths (missing key is `fresh` — a new player genuinely has no
   * history; a corrupt value or a failed read is NOT fresh — we don't know
   * the true rating) let the write path protect durable history.
   */
  private async readRatingTracked(addr: `0x${string}`): Promise<[number, boolean]> {
    try {
      const raw = await this.redis.hget(ratingKey(addr), 'rating');
      if (raw === null) return [DEFAULT_RATING, true]; // new player: no history to destroy
      const rating = Number(raw);
      if (!Number.isFinite(rating)) {
        this.log.warn('rating:corrupt_value', { address: addr, raw });
        return [DEFAULT_RATING, false]; // unknown true rating
      }
      return [Math.round(rating), true];
    } catch (err) {
      this.log.warn('rating:read_failed', {
        address: addr,
        error: err instanceof Error ? err.message : String(err),
        note: 'Read failed — the write path skips rather than baseline the durable rating on the fallback',
      });
      return [DEFAULT_RATING, false]; // unknown true rating
    }
  }
}
