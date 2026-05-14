/** query-client.ts — TanStack QueryClient factory + browser singleton + server
 *  fresh-per-request guard. Tests usan vi.resetModules() para isolar el
 *  closure module-level (browserQueryClient) entre escenarios. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalWindow = global.window;

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  // Restore jsdom's `window` if a test deleted it
  if (originalWindow && typeof global.window === 'undefined') {
    (global as { window: typeof originalWindow }).window = originalWindow;
  }
});

describe('query-client — DEFAULT_QUERY_OPTIONS', () => {
  it('QC.1 — exposes staleTime 60s, gcTime 5min, retry 2, refetchOnWindowFocus false', async () => {
    const { DEFAULT_QUERY_OPTIONS } = await import('@/lib/query-client');
    expect(DEFAULT_QUERY_OPTIONS).toMatchObject({
      queries: {
        staleTime: 60_000,
        gcTime: 5 * 60_000,
        retry: 2,
        refetchOnWindowFocus: false,
      },
    });
  });
});

describe('query-client — getQueryClient', () => {
  it('QC.2 — server context (window=undefined) returns a fresh client per call', async () => {
    // Remove window to simulate Node/SSR context
    // biome-ignore lint/performance/noDelete: needed to switch to server path
    delete (global as { window?: unknown }).window;

    const { getQueryClient } = await import('@/lib/query-client');
    const a = getQueryClient();
    const b = getQueryClient();
    expect(a).not.toBe(b);
  });

  it('QC.3 — browser context returns the SAME singleton across calls', async () => {
    // jsdom env already provides `window`; ensure it's there
    if (typeof global.window === 'undefined' && originalWindow) {
      (global as { window: typeof originalWindow }).window = originalWindow;
    }
    const { getQueryClient } = await import('@/lib/query-client');
    const a = getQueryClient();
    const b = getQueryClient();
    expect(a).toBe(b);
  });
});
