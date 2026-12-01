import type { DuelRecord, HistoryStats } from '@/history/data/types';
import { IS_MOCK_MODE } from '@/shared/lib/env';

/**
 * Single source of truth for the history data path. The server prefetch on
 * app/(app)/history/page.tsx and HistoryContent's useQuery share this key and
 * loader, so the hydrated cache feeds the first client render directly.
 *
 * In mock mode the loader reads the mock module directly (browser- and
 * server-safe: assertMockMode runs at that module's scope and mock mode is
 * baked into both bundles). Outside mock mode it hits the worker API.
 *
 * Degradation contract (production report: `/api/duels/history` 404 spam):
 * - No API base configured (NEXT_PUBLIC_API_URL unset, default '') → the
 *   endpoint cannot exist on the Next origin; return the empty history
 *   immediately instead of firing a doomed same-origin request.
 * - HTTP 404 → the worker API is reachable but the endpoint is not deployed
 *   yet; same empty-history degradation, no retry storm.
 * Other failures still throw so React Query surfaces the error state.
 */
export const HISTORY_QUERY_KEY = ['duels', 'history'] as const;

export interface HistoryPayload {
  duels: DuelRecord[];
  stats: HistoryStats;
}

/**
 * Fresh empty payload per call. Native review finding R3-shared-empty-history:
 * the previous module-level EMPTY_HISTORY const was returned BY REFERENCE —
 * React Query caches by reference, so a single mutation of the cached payload
 * would corrupt every future empty-history result. Always hand out a new
 * object (this includes a fresh `stats`, never a shared nested reference).
 */
export function emptyHistory(): HistoryPayload {
  return {
    duels: [],
    stats: { totalDuels: 0, wins: 0, losses: 0, winRate: '0%' },
  };
}

export function historyApiBase(): string {
  // NEXT_PUBLIC_* is inlined by Next at build time on the client and read from
  // process.env on the server; the typed env module would pull server-only code
  // into the client bundle here.
  return (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
}

/**
 * Request timeout in milliseconds.  Used by `fetchHistory` to abort an HTTP
 * call that never resolves.  Exported so tests assert against the constant
 * rather than a literal.
 */
export const REQUEST_TIMEOUT_MS = 10_000;

export async function fetchHistory(callerSignal?: AbortSignal): Promise<HistoryPayload> {
  if (IS_MOCK_MODE) {
    const mod = await import('@/history/data/mock-duels');
    return { duels: mod.MOCK_DUELS, stats: mod.MOCK_HISTORY_STATS };
  }
  const base = historyApiBase();
  if (!base) {
    // Degradation is observable (canonical single line — logging skill) —
    // EXCEPT inside a Speculation-Rules prerender (document.prerendering,
    // Chrome 108+): the prefetch renders /history in a hidden document with
    // no user action, so the warn fired on matchmaking/duel visits that never
    // touched the history page (director console, 2026-12-01). The prerender
    // is discarded on activation and the real visit re-runs fetchHistory,
    // which reports the degradation then.
    if (typeof document === 'undefined' || !document.prerendering) {
      console.warn(
        '[history] degraded: no API base configured (NEXT_PUBLIC_API_URL unset) — returning empty history',
      );
    }
    return emptyHistory();
  }
  const fetchSignal = callerSignal
    ? AbortSignal.any([callerSignal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const res = await fetch(`${base}/api/duels/history`, { signal: fetchSignal });
  if (res.status === 404) {
    console.warn(
      `[history] degraded: endpoint 404 at ${base}/api/duels/history (not deployed) — returning empty history`,
    );
    return emptyHistory();
  }
  if (!res.ok) throw new Error(`[history] API responded with ${res.status}`);
  return res.json();
}
