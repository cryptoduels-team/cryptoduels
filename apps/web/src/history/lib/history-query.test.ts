import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom does not implement document.prerendering (Speculation Rules API);
// default the property to false (configurable) so tests can flip it.
Object.defineProperty(document, 'prerendering', { value: false, configurable: true });

// IS_MOCK_MODE is read at module scope by history-query; per-test module
// re-evaluation (vi.resetModules + vi.doMock) selects the mode.
/** Value the outer environment had for the API base — the leak canary
 *  compares against THIS, not against test literals (native review
 *  R3-leak-test-literal-only). */
const ORIGINAL_API_URL = process.env.NEXT_PUBLIC_API_URL;

describe('fetchHistory', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  afterEach(() => {
    // R1-N8: restore the prerender flag even on failure — a leak flips
    // prerendering=true and silently suppresses the no-base warn the next
    // test asserts.
    Object.defineProperty(document, 'prerendering', { value: false, configurable: true });
    // Vitest official docs: env values do NOT reset between tests — unstub
    // here so stubbed API bases never leak into sibling tests/files.
    vi.unstubAllEnvs();
    // A spy on a platform builtin (`AbortSignal.timeout`) that survives a test
    // that threw before its own mockRestore poisons every later test in this
    // file, and produces the kind of 1-in-N failure nobody can reproduce.
    vi.restoreAllMocks();
  });

  it('no API base configured → empty history WITHOUT firing a same-origin request', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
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
    // Degradation is observable (native review R3-history-404-silent).
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toMatch(/history.*degraded/);
    warnSpy.mockRestore();
  });

  it('no API base + Speculation-Rules prerender → empty history, NO warn (the real visit reports it)', async () => {
    // A Speculation-Rules prefetch renders /history in a hidden document with
    // no user action: the warn fired on matchmaking/duel visits that never
    // touched the history page (director console, 2026-12-01). The prerender
    // is discarded on activation and the real visit re-runs fetchHistory,
    // reporting the degradation then — so silencing it while
    // document.prerendering loses no observability.
    Object.defineProperty(document, 'prerendering', { value: true, configurable: true });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const result = await fetchHistory();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.duels).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
    // prerendering restoration moved to afterEach (R1-N8).
  });

  it('HTTP 404 → empty history (endpoint not deployed), no throw', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com'); // env no longer leaks between tests
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const result = await fetchHistory();

    expect(result.duels).toEqual([]);
    expect(result.stats.totalDuels).toBe(0);
    // Degradation is observable (native review R3-history-404-silent).
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toMatch(/history.*degraded.*404/);
    warnSpy.mockRestore();
  });

  it('empty-history degradation returns INDEPENDENT payloads (no shared reference)', async () => {
    // Native review finding R3-shared-empty-history: fetchHistory returned
    // the module-level EMPTY_HISTORY object by reference. React Query caches
    // by reference — any mutation of the cached payload (structural sharing
    // anti-pattern) would corrupt every future empty-history result.
    vi.stubGlobal('fetch', vi.fn());
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const first = await fetchHistory();
    first.duels.push({ id: 'mutated' } as never);
    first.stats.totalDuels = 99;

    const second = await fetchHistory();
    expect(second.duels).toEqual([]);
    expect(second.stats.totalDuels).toBe(0);
    expect(second).not.toBe(first);
  });

  it('HTTP 500 → throws (React Query error state)', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('boom', { status: 500 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    await expect(fetchHistory()).rejects.toThrow('[history] API responded with 500');
  });

  it('does not leak the API base into the environment after previous tests', () => {
    // Native review finding R3-history-env-leak: the 404/500/success tests
    // stub NEXT_PUBLIC_API_URL; Vitest does NOT reset env between tests
    // (official docs) and the leak breaks order-independent runs — the
    // first test of this file assumes no base is configured. Compared
    // against the file-load value, not test literals (R3-leak-test-literal-only).
    expect(process.env.NEXT_PUBLIC_API_URL).toBe(ORIGINAL_API_URL);
  });

  it('success → JSON payload passthrough with trailing-slash-trimmed base', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com/');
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
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/api/duels/history',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('aborts the request when the timeout signal fires', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    // Border substitution: waiting the real 10 s is platform behaviour we do not
    // own. What we own is that the signal handed to fetch is wired to it, so the
    // call can never hang forever.
    const timeoutController = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeoutController.signal);
    let received: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        received = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted', 'AbortError'));
          });
        });
      }),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory, REQUEST_TIMEOUT_MS } = await import('./history-query');

    const promise = fetchHistory();
    expect(timeoutSpy).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    timeoutController.abort();

    await expect(promise).rejects.toThrow('The operation was aborted');
    expect(received?.aborted).toBe(true);
    timeoutSpy.mockRestore();
  });

  it('an already-aborted external signal rejects instead of returning data', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.signal?.aborted)
          throw new DOMException('The operation was aborted', 'AbortError');
        return new Response(JSON.stringify({ duels: [], stats: {} }), { status: 200 });
      }),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const controller = new AbortController();
    controller.abort();

    await expect(fetchHistory(controller.signal)).rejects.toThrow('The operation was aborted');
  });

  it('success path still returns the parsed payload when a signal is passed', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    const payload = {
      duels: [{ id: 'd1' }],
      stats: { totalDuels: 1, wins: 1, losses: 0, winRate: '100%' },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const controller = new AbortController();
    const result = await fetchHistory(controller.signal);

    expect(result).toEqual(payload);
  });

  it('HTTP 404 still returns empty history without throwing when a signal is passed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );
    vi.doMock('@/shared/lib/env', () => ({ IS_MOCK_MODE: false }));
    const { fetchHistory } = await import('./history-query');

    const controller = new AbortController();
    const result = await fetchHistory(controller.signal);

    expect(result.duels).toEqual([]);
    expect(result.stats.totalDuels).toBe(0);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toMatch(/history.*degraded.*404/);
    warnSpy.mockRestore();
  });
});
