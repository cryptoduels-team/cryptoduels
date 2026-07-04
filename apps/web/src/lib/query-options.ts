/**
 * Per-domain query options for TanStack Query.
 *
 * Pattern from tanstack-query skill: use queryOptions() for typed,
 * shared definitions with per-query staleTime overrides.
 *
 * Stale times (from caching-strategies skill):
 * - balance: 5s — changes on every deposit/withdraw/duel
 * - inDuel: 5s — changes on match start/end
 * - RNS: 24h — .ron names change rarely
 * - config: 5min — tiers/feeBps change only on admin tx
 * - history: 60s — default, append-only
 */

import { queryKeys } from './query-keys.js'

/** Domain keys for staleTime lookup. */
export type StaleDomain = keyof typeof staleTimes;

/** Per-domain staleTime in milliseconds. */
export const staleTimes = {
  /** Player balance — changes on deposit/withdraw/duel resolve. */
  balance: 5_000,
  /** In-duel status — changes on match start/end. */
  inDuel: 5_000,
  /** RNS resolution — .ron names change rarely. */
  rns: 24 * 60_000,
  /** Game config — tiers/feeBps change only on admin tx. */
  config: 5 * 60_000,
  /** Duel history — append-only, 60s default. */
  history: 60_000,
  /** Transaction list — append-only, 60s default. */
  transactions: 60_000,
} as const
