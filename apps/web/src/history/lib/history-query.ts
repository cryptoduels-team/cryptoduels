import { IS_MOCK_MODE } from '@/shared/lib/env';

/**
 * Single source of truth for the history data path. The server prefetch on
 * app/(app)/history/page.tsx and HistoryContent's useQuery share this key and
 * loader, so the hydrated cache feeds the first client render directly.
 *
 * In mock mode the loader reads the mock module directly (browser- and
 * server-safe: assertMockMode runs at that module's scope and mock mode is
 * baked into both bundles). Outside mock mode it hits the worker API.
 */
export const HISTORY_QUERY_KEY = ['duels', 'history'] as const;

export async function fetchHistory() {
  if (IS_MOCK_MODE) {
    const mod = await import('@/history/data/mock-duels');
    return { duels: mod.MOCK_DUELS, stats: mod.MOCK_HISTORY_STATS };
  }
  // NEXT_PUBLIC_* is inlined by Next at build time on the client and read from
  // process.env on the server; the typed env module would pull server-only code
  // into the client bundle here.
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ''}/api/duels/history`);
  if (!res.ok) throw new Error(`[history] API responded with ${res.status}`);
  return res.json();
}
