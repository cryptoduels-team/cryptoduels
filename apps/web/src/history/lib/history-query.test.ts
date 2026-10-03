import { beforeEach, describe, expect, it, vi } from 'vitest';

// IS_MOCK_MODE is read at module scope by history-query; per-test module
// re-evaluation (vi.resetModules + vi.doMock) selects the mode.
vi.mock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));

describe('fetchHistory', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('no API base configured → empty history WITHOUT firing a same-origin request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const result = await fetchHistory();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toEqual({
      duels: [],
      stats: { totalDuels: 0, wins: 0, losses: 0, winRate: '0%' },
    });
  });

  it('HTTP 404 → empty history (endpoint not deployed), no throw', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const result = await fetchHistory();

    expect(result.duels).toEqual([]);
    expect(result.stats.totalDuels).toBe(0);
  });

  it('HTTP 500 → throws (React Query error state)', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 500 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    await expect(fetchHistory()).rejects.toThrow('[history] API responded with 500');
  });

  it('success → JSON payload passthrough with trailing-slash-trimmed base', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/';
    const payload = {
      duels: [{ id: 'd1' }],
      stats: { totalDuels: 1, wins: 1, losses: 0, winRate: '100%' },
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const result = await fetchHistory();

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/api/duels/history');
  });
});
