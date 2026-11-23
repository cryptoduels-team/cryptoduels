/**
 * Pure helpers for the pong end-of-game `reason` plumbing.
 *
 * Extracted from `pong-handlers.ts` to keep that file under the 400-LoC
 * convention (docs/product/CONVENTIONS.md). Two concerns live here:
 *
 *   1. `humanReason()` — maps the union variant to the Spanish RAE string
 *      shown to players in the `pong:game_over.finalReason` field.
 *   2. `resolveReason()` — central decision: cache hit vs fallback. Returns
 *      both the wire-payload `reason` AND a `reasonSource` discriminator so
 *      the audit log can record cache_hit / fallback_cache_miss /
 *      fallback_no_cache without duplicating the conditional in two emit
 *      functions.
 *
 * No I/O, no side effects. Safe to unit-test in isolation.
 */

import type { GameEndContext } from '../games/pong/game-manager.js';

export type GameOverReason = GameEndContext['reason'];

/**
 * Three discrete sources for the wire `reason`:
 *   - `cache_hit`: the endedGames cache contained the real reason.
 *   - `fallback_cache_miss`: cache was wired in but didn't have this duelId
 *      (worker restart / TTL eviction / arrival before endGame).
 *   - `fallback_no_cache`: dep not wired at all (legacy callers / unit tests).
 *
 * Distinguishing the two fallback modes matters for SRE — `fallback_no_cache`
 * in production logs would indicate a regression in the wiring layer, while
 * `fallback_cache_miss` is the expected (rare) race-condition outcome.
 */
export type ReasonSource = 'cache_hit' | 'fallback_cache_miss' | 'fallback_no_cache';

export interface ResolvedReason {
  readonly reason: GameOverReason;
  readonly source: ReasonSource;
}

/**
 * Maps the game-end reason to a human-readable Spanish RAE string for the
 * `finalReason` field in `pong:game_over`. First word capitalised only.
 *
 * Exhaustiveness: the `default: never` branch is a compile-time gate. If
 * `GameOverReason` grows a new variant (e.g. 'cheat') and this switch is not
 * updated, TS fails the build right here.
 */
export function humanReason(reason: GameOverReason): string {
  switch (reason) {
    case 'points':
      return 'Duelo resuelto en cadena';
    case 'time':
      return 'Tiempo agotado';
    case 'forfeit':
      return 'Oponente abandonó';
    case 'sudden_death':
      return 'Muerte súbita';
    case 'golden_goal':
      return 'Gol de oro';
    case 'draw':
      return 'Empate';
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

/**
 * Resolve the wire `reason` against the `endedGames` cache.
 *
 * Centralising this single decision means both emit paths
 * (`emitPongResolved` / `emitPongDraw`) log the same `reasonSource`
 * vocabulary, so a grep on `reasonSource:fallback_*` over both event names
 * captures every cache-miss path in production.
 *
 * `fallbackReason` is what each caller wants the wire to carry when the cache
 * is silent — `'points'` for the resolved path, `'draw'` for the draw path —
 * preserving the legacy behaviour before T-M1.
 */
export function resolveReason(
  duelId: bigint,
  fallbackReason: GameOverReason,
  endedGames: Map<bigint, { reason: GameOverReason }> | undefined,
): ResolvedReason {
  if (!endedGames) return { reason: fallbackReason, source: 'fallback_no_cache' };
  const cached = endedGames.get(duelId);
  if (cached) return { reason: cached.reason, source: 'cache_hit' };
  return { reason: fallbackReason, source: 'fallback_cache_miss' };
}
