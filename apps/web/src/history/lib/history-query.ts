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

export const EMPTY_HISTORY: HistoryPayload = {
  duels: [],
  stats: { totalDuels: 0, wins: 0, losses: 0, winRate: '0%' },
};

export function historyApiBase(): string {
  // NEXT_PUBLIC_* is inlined by Next at build time on the client and read from
  // process.env on the server; the typed env module would pull server-only code
  // into the client bundle here.
  return (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
}

export async function fetchHistory(): Promise<HistoryPayload> {
  if (IS_MOCK_MODE) {
    const mod = await import('@/history/data/mock-duels');
    return { duels: mod.MOCK_DUELS, stats: mod.MOCK_HISTORY_STATS };
  }
  const base = historyApiBase();
  if (!base) return EMPTY_HISTORY;
  const res = await fetch(`${base}/api/duels/history`);
  if (res.status === 404) return EMPTY_HISTORY;
  if (!res.ok) throw new Error(`[history] API responded with ${res.status}`);
  return res.json();
}
