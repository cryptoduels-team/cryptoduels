'use client';

import { useQuery } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { usePublicClient, useWatchContractEvent } from 'wagmi';
import { TEST_WALLET_ADDRESS, walletWrapper } from '@/test/wallet-context';
import { useDuelResultVerification } from './useDuelResultVerification';

vi.mock('wagmi', () => ({
  useWatchContractEvent: vi.fn(),
  usePublicClient: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
}));

vi.mock('@/shared/lib/analytics', () => ({
  trackEvent: vi.fn(),
}));

vi.mock('@/shared/lib/toast', () => ({
  notify: vi.fn(),
}));

import { trackEvent as trackEventImport } from '@/shared/lib/analytics';
import { notify as notifyImport } from '@/shared/lib/toast';

function getTrackEvent() {
  return vi.mocked(trackEventImport);
}

function getNotify() {
  return vi.mocked(notifyImport);
}

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;
const DUEL_ID = 42n;

function makeDuelResolvedLog(duelId: bigint, winner: `0x${string}`, blockNumber = 100n) {
  return {
    args: {
      duelId,
      winner,
      seed: 123456n,
      gameType: 1,
      prize: 20_000_000n,
      fee: 400_000n,
    },
    blockNumber,
  };
}

/**
 * The browser cannot reach Axiom itself, so the log helper posts to our own
 * /api/log. That HTTP call is the boundary: this stub replaces `fetch` and
 * returns the request bodies — the audit trail the events have to reach.
 */
function captureLogPosts(): { event: string; fields: Record<string, unknown> }[] {
  const sent: { event: string; fields: Record<string, unknown> }[] = [];
  vi.stubGlobal('navigator', { sendBeacon: undefined });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: { body: string }) => {
      if (url === '/api/log') sent.push(JSON.parse(init.body));
      return Promise.resolve(new Response('{}'));
    }),
  );
  return sent;
}

describe('useDuelResultVerification', () => {
  let capturedOnLogs: ((logs: unknown[]) => void) | undefined;
  let mockSafeBlock: bigint | undefined;
  let mockClient: {
    getContractEvents: Mock;
    getBlockNumber: Mock;
    getBlock: Mock;
    readContract: Mock;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnLogs = undefined;
    mockSafeBlock = undefined;
    mockClient = {
      getContractEvents: vi.fn().mockResolvedValue([]),
      getBlockNumber: vi.fn().mockResolvedValue(1_000_000n),
      getBlock: vi.fn().mockResolvedValue({ number: 1_000_000n }),
      // The polling fallback reads the duel's own resolvable window from the chain.
      // Index 6 of the Duel tuple is createdBlock; 999 700 + a 300-block window ends
      // exactly at the mocked head, so one poll covers the duel's whole lifetime.
      readContract: vi.fn(async ({ functionName }: { functionName: string }) =>
        functionName === 'duels'
          ? [
              '0x0000000000000000000000000000000000000001',
              '0x0000000000000000000000000000000000000002',
              1_000_000n,
              0,
              1,
              1,
              999_700n,
              '0x0000000000000000000000000000000000000000000000000000000000000000',
              0n,
              false,
              1000,
              1,
            ]
          : 300n,
      ),
    };

    (useWatchContractEvent as Mock).mockImplementation(
      (config: { onLogs?: (logs: unknown[]) => void }) => {
        capturedOnLogs = config.onLogs;
      },
    );

    (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });
    (usePublicClient as Mock).mockReturnValue(mockClient);

    for (const key of Object.keys(sessionStorage)) {
      sessionStorage.removeItem(key);
    }
  });

  it('returns pending state when no WS result is provided', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, undefined), {
      wrapper: walletWrapper(),
    });
    expect(result.current.state.kind).toBe('pending');
  });

  it('transitions to optimistic when markOptimistic is called', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });
    expect(result.current.state.kind).toBe('pending');

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state.kind).toBe('optimistic');
  });

  it('transitions to verified when chain winner matches WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');
    if (result.current.state.kind === 'verified') {
      expect(result.current.state.verifiedResult).toEqual({
        winner: PLAYER_A,
        prize: 20_000_000n,
        seed: 123456n,
        gameType: 1,
        blockNumber: 100n,
      });
    }
  });

  it('transitions to mismatch when chain winner differs from WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  it('returns chain winner as source of truth on mismatch', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
    if (result.current.state.kind === 'mismatch') {
      expect(result.current.state.verifiedResult.winner).toBe(PLAYER_B);
    }
  });

  it('markOptimistic is monotonic - does not regress from terminal state', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state.kind).toBe('verified');
  });

  it('onLogs replay does not downgrade mismatch back to verified', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  it('walks past malformed logs and resolves to verified from valid entry', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      capturedOnLogs?.([
        {} as Record<string, never>,
        { args: { duelId: 99n, winner: PLAYER_B } },
        { args: { duelId: DUEL_ID } },
        makeDuelResolvedLog(DUEL_ID, PLAYER_A),
      ]);
    });

    expect(result.current.state.kind).toBe('verified');
    if (result.current.state.kind === 'verified') {
      expect(result.current.state.blockNumber).toBe(100n);
    }
  });

  it('changing duelId resets state machine (R3-01 fund-safety)', () => {
    sessionStorage.clear();

    const FIRST_DUEL = 42n;
    const SECOND_DUEL = 99n;

    const { result, rerender } = renderHook(
      ({ duelId }: { duelId: bigint }) => useDuelResultVerification(duelId, PLAYER_A),
      { initialProps: { duelId: FIRST_DUEL }, wrapper: walletWrapper() },
    );

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(FIRST_DUEL, PLAYER_A)]);
    });
    expect(result.current.state.kind).toBe('verified');

    rerender({ duelId: SECOND_DUEL });
    expect(result.current.state.kind).toBe('pending');

    act(() => {
      capturedOnLogs?.([makeDuelResolvedLog(SECOND_DUEL, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');
  });

  // ── grv-08: FINALIZED state ────────────────────────────────────────────
  describe('finalized state', () => {
    it('transitions from verified to finalized when safeBlock passes event block', () => {
      mockSafeBlock = 150n;
      (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      expect(result.current.state.kind).toBe('finalized');
    });

    it('stays verified when safeBlock is behind event block', () => {
      mockSafeBlock = 50n;
      (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      expect(result.current.state.kind).toBe('verified');
    });

    it('does NOT transition to finalized from mismatch state', () => {
      mockSafeBlock = 200n;
      (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B, 100n)]);
      });

      expect(result.current.state.kind).toBe('mismatch');
    });
  });

  // ── onSkip structured logging (GGA Security Logging rule) ──────────────
  // A skip on a fund-adjacent path has to reach the audit trail above (the
  // file-scope captureLogPosts stub), not just the console.
  describe('onSkip structured logging', () => {
    it('ships missing-args skip events to the structured log', () => {
      const sent = captureLogPosts();

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([{} as Record<string, never>]);
      });

      // A skip on a fund-adjacent path has to reach the audit trail, and console
      // output never leaves the browser.
      expect(sent).toHaveLength(1);
      expect(sent[0]?.event).toBe('duel_result_skip');
      expect(sent[0]?.fields).toMatchObject({
        reason: 'missing-args',
        missing: 'args',
        duelId: DUEL_ID.toString(),
      });
    });

    it('surfaces the foreign log duelId on unrelated-duel skip', () => {
      const sent = captureLogPosts();

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(99n, PLAYER_B)]);
      });

      // The player has to be able to tell which duel the skipped log belonged to.
      expect(sent).toHaveLength(1);
      expect(sent[0]?.event).toBe('duel_result_skip');
      expect(sent[0]?.fields).toMatchObject({
        reason: 'unrelated-duel',
        duelId: DUEL_ID.toString(),
        skippedLogDuelId: '99',
      });
    });
  });

  // ── grv-03: sessionStorage persistence ──────────────────────────────────
  describe('sessionStorage persistence', () => {
    it('persists state to sessionStorage on non-pending transitions', () => {
      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        result.current.markOptimistic();
      });

      const key = `duel:${DUEL_ID}`;
      const stored = sessionStorage.getItem(key);
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(parsed.state).toBe('optimistic');
      expect(parsed.duelId).toBe(DUEL_ID.toString());
      expect(parsed.wsWinner).toBe(PLAYER_A);
      expect(typeof parsed.timestamp).toBe('number');
    });

    it('does NOT persist pending state', () => {
      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });
      expect(sessionStorage.getItem(`duel:${DUEL_ID}`)).toBeNull();
    });

    it('removes sessionStorage entry on terminal states', () => {
      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        result.current.markOptimistic();
      });

      expect(sessionStorage.getItem(`duel:${DUEL_ID}`)).not.toBeNull();

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
      });

      expect(sessionStorage.getItem(`duel:${DUEL_ID}`)).toBeNull();
    });

    it('removes stale sessionStorage entries (>60s)', () => {
      const key = `duel:${DUEL_ID}`;
      sessionStorage.setItem(
        key,
        JSON.stringify({
          state: 'optimistic',
          timestamp: Date.now() - 120_000,
        }),
      );

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });
      expect(result.current.state.kind).toBe('pending');
    });
  });

  // ── blockTag safe integration ──────────────────────────────────
  describe('blockTag safe integration', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('reads the safe head via getBlock({ blockTag: "safe" }) for the finalized transition', async () => {
      mockSafeBlock = 500n;
      (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });
      mockClient.getBlock.mockResolvedValueOnce({ number: 500n });

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      // viem's getBlockNumber is latest-only (it silently ignores blockTag), so the
      // safe head must come from getBlock with an explicit blockTag — the ~12s
      // post-L2 confirmation the finalized transition is named after.
      const options = (useQuery as Mock).mock.calls.at(-1)?.[0] as {
        queryFn: () => Promise<bigint>;
      };
      const safeHead = await options.queryFn();

      expect(safeHead).toBe(500n);
      expect(mockClient.getBlock).toHaveBeenCalledWith({ blockTag: 'safe' });
    });

    it('grv-04b — a failing safe-head read is logged once and leaves the state machine intact', () => {
      // The safe-head read can reject persistently (RPC outage). Without an
      // observable signal the verified → finalized transition dies silently.
      // Telemetry is the file's existing channel, so the log is observed
      // through its /api/log boundary — mocking the module would also mock it
      // out of the sibling onSkip tests that rely on the real implementation.
      const sent: { event: string; fields: Record<string, unknown> }[] = [];
      vi.stubGlobal('navigator', { sendBeacon: undefined });
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init: { body: string }) => {
          if (url === '/api/log') sent.push(JSON.parse(init.body));
          return Promise.resolve(new Response('{}'));
        }),
      );
      (useQuery as Mock).mockReturnValue({ data: undefined, error: new Error('rpc down') });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
      });

      // The failure must not crash the machine: the watch path still verifies.
      expect(result.current.state.kind).toBe('verified');
      expect(sent).toHaveLength(1);
      expect(sent[0]?.event).toBe('safe_head_error');
      expect(sent[0]?.fields).toMatchObject({ duelId: DUEL_ID.toString() });
    });

    it('grv-04b — without a publicClient the safe-head query is disabled and its queryFn is total', () => {
      // A missing publicClient used to make the queryFn resolve `undefined`,
      // which TanStack v5 rejects with 'Query data cannot be undefined' — a
      // spurious error state feeding the safe_head_error channel with noise.
      // The read must be disabled instead, and the queryFn must be total.
      const sent = captureLogPosts();
      (usePublicClient as Mock).mockReturnValue(undefined);
      (useQuery as Mock).mockReturnValue({ data: undefined });

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      // The watch path still verifies; no telemetry noise for a disabled read.
      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
      });

      const options = (useQuery as Mock).mock.calls.at(-1)?.[0] as {
        enabled: boolean;
        queryFn: () => unknown;
      };
      expect(options.enabled).toBe(false);
      // Total: a missing client throws rather than flowing `undefined` into
      // TanStack v5 ('Query data cannot be undefined').
      expect(() => options.queryFn()).toThrow('publicClient unavailable');
      expect(sent).toHaveLength(0);
    });
  });

  // ── duel_resolved analytics (Wave 6: monitoring-observability/config-game-analytics) ──
  // Firing semantics: exactly once when the result reaches on-chain `verified`
  // (never on mismatch, never again on finalized). `outcome` is derived by
  // comparing the chain winner with the connected account locally; the
  // address itself is never tracked (privacy rule).
  describe('duel_resolved analytics', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('fires duel_resolved on verified with outcome=win when the account is the chain winner', () => {
      const trackEvent = getTrackEvent();

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper({ address: PLAYER_A }),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      // The connected account IS the chain winner → outcome=win.
      expect(trackEvent).toHaveBeenCalledWith('duel_resolved', {
        gameType: 1,
        outcome: 'win',
      });
    });

    it('fires duel_resolved with outcome=loss when the account is not the chain winner', () => {
      const trackEvent = getTrackEvent();

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      expect(trackEvent).toHaveBeenCalledWith('duel_resolved', {
        gameType: 1,
        outcome: 'loss',
      });
    });

    it('fires duel_resolved without outcome when no wallet is connected', () => {
      const trackEvent = getTrackEvent();

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      // No connected account → no `outcome` field (the call is asserted exact,
      // so an extra key fails).
      expect(trackEvent).toHaveBeenCalledWith('duel_resolved', {
        gameType: 1,
      });
    });

    it('does NOT fire duel_resolved on mismatch (duel_mismatch fires instead)', () => {
      const trackEvent = getTrackEvent();

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
      });

      expect(result.current.state.kind).toBe('mismatch');
      expect(trackEvent).not.toHaveBeenCalledWith('duel_resolved', expect.anything());
    });

    it('does NOT fire duel_resolved twice for verified then finalized (dedupe ref)', () => {
      const trackEvent = getTrackEvent();
      mockSafeBlock = 150n;
      (useQuery as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      const firstCallCount = trackEvent.mock.calls.filter((c) => c[0] === 'duel_resolved').length;
      expect(firstCallCount).toBe(1);

      // Flush timers and settle verified -> finalized: still exactly one fire.
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.state.kind).toBe('finalized');
      const secondCallCount = trackEvent.mock.calls.filter((c) => c[0] === 'duel_resolved').length;
      expect(secondCallCount).toBe(1);
    });
  });

  // ── grv-06: mismatch alert ──────────────────────────────────────────────
  describe('mismatch alert', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('fires trackEvent and notify exactly once per duelId', async () => {
      const trackEvent = getTrackEvent();
      const notify = getNotify();

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
      });

      expect(result.current.state.kind).toBe('mismatch');
      expect(trackEvent).toHaveBeenCalledTimes(1);
      // Privacy: the event carries the duel id and NOT the two wallet
      // addresses (`toHaveBeenCalledWith` is exact, so extra keys fail).
      expect(trackEvent).toHaveBeenCalledWith('duel_mismatch', { duelId: DUEL_ID.toString() });
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith('Resultado no coincide', {
        description: expect.stringContaining('El resultado en la blockchain'),
        type: 'error',
      });

      // sessionStorage gate prevents re-firing
      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledTimes(1);
    });

    it('fires mismatch alert from polling path', async () => {
      const trackEvent = getTrackEvent();
      const notify = getNotify();

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
        wrapper: walletWrapper(),
      });

      act(() => {
        result.current.markOptimistic();
      });

      let callIndex2 = 0;
      (mockClient.getContractEvents as Mock).mockImplementation(async () => {
        const idx = callIndex2++;
        if (idx === 0) {
          return [];
        }
        return [makeDuelResolvedLog(DUEL_ID, PLAYER_B)];
      });

      // Wrap in act(async) to flush setTimeout chain + async setState
      // First poll at 3s, second poll at 7s
      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      // Second poll: advance 4s more (7s total from start)
      await act(async () => {
        vi.advanceTimersByTime(4000);
      });

      expect(result.current.state.kind).toBe('mismatch');
      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(trackEvent).toHaveBeenCalledWith('duel_mismatch', { duelId: DUEL_ID.toString() });
      expect(notify).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useDuelResultVerification — polling fallback (grv-06)', () => {
  let capturedOnLogs: ((logs: unknown[]) => void) | undefined;
  let mockClient: {
    getContractEvents: Mock;
    getBlockNumber: Mock;
    getBlock: Mock;
    readContract: Mock;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnLogs = undefined;
    mockClient = {
      getContractEvents: vi.fn().mockResolvedValue([]),
      getBlockNumber: vi.fn().mockResolvedValue(1_000_000n),
      getBlock: vi.fn().mockResolvedValue({ number: 1_000_000n }),
      // The polling fallback reads the duel's own resolvable window from the chain.
      // Index 6 of the Duel tuple is createdBlock; 999 700 + a 300-block window ends
      // exactly at the mocked head, so one poll covers the duel's whole lifetime.
      readContract: vi.fn(async ({ functionName }: { functionName: string }) =>
        functionName === 'duels'
          ? [
              '0x0000000000000000000000000000000000000001',
              '0x0000000000000000000000000000000000000002',
              1_000_000n,
              0,
              1,
              1,
              999_700n,
              '0x0000000000000000000000000000000000000000000000000000000000000000',
              0n,
              false,
              1000,
              1,
            ]
          : 300n,
      ),
    };

    (useWatchContractEvent as Mock).mockImplementation(
      (config: { onLogs?: (logs: unknown[]) => void }) => {
        capturedOnLogs = config.onLogs;
      },
    );

    (useQuery as Mock).mockReturnValue({ data: undefined });
    (usePublicClient as Mock).mockReturnValue(mockClient);
    // Fake timers are the polling contract's test seam (4 s polls, 30 s re-arm).
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('finds resolved event on second poll and transitions to verified', async () => {
    const wrapper = walletWrapper();
    // Mock returns [] on first poll, events on second poll.
    // Bounded to the duel's own window: 301 blocks → 2 chunked requests per poll
    // (200 + 101), not 11 for a guessed 2 000-block lookback.
    let pollNum = 0;
    (mockClient.getContractEvents as Mock).mockImplementation(async () => {
      // First poll (pollNum=0): always empty
      if (pollNum === 0) return [];
      // Second poll and beyond: return the log
      return [makeDuelResolvedLog(DUEL_ID, PLAYER_A)];
    });

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper,
    });

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state.kind).toBe('optimistic');

    // First poll at ~3s: 2 chunked requests, no match → optimistic
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(2);
    expect(result.current.state.kind).toBe('optimistic');

    // Second poll at ~7s: 2 more requests, finds the event
    pollNum = 1;
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(4);
    expect(result.current.state.kind).toBe('verified');
  });

  it('gives up after max attempts and stays optimistic', async () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // All chunks always return empty — mockImplementation stays as default ([]).

    // Advance in chunks to ensure each setTimeout chain completes
    for (let i = 0; i < 10; i++) {
      const delay = i === 0 ? 3000 : 4000;
      await act(async () => {
        vi.advanceTimersByTime(delay);
      });
    }

    // 2 chunks per poll × 10 polls = 20 calls. Before the range was bounded this was
    // 110 requests, most of them re-reading blocks that could not hold the event.
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(20);
    expect(result.current.state.kind).toBe('optimistic');
  });

  it('falls back to the wide lookback when the duel window cannot be read', async () => {
    const wrapper = walletWrapper();
    // Asymmetry on purpose: if the chain will not tell us the duel's lifetime, we
    // scan MORE blocks, not fewer. A narrow guess here can hide the event that
    // decides a player's prize, and a silent miss is worse than the RPC cost.
    (mockClient.readContract as Mock).mockRejectedValue(new Error('rpc down'));
    (mockClient.getContractEvents as Mock).mockResolvedValue([]);

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper,
    });

    act(() => {
      result.current.markOptimistic();
    });
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    // 2 001 blocks → 11 chunked requests, the pre-bound cost, still inside the
    // provider's 200-block ceiling thanks to the chunker.
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(11);
    expect(result.current.state.kind).toBe('optimistic');
  });

  it('resets polling when duelId changes', async () => {
    const wrapper = walletWrapper();
    const FIRST_DUEL = 42n;
    const SECOND_DUEL = 99n;

    const { result, rerender } = renderHook(
      ({ duelId }: { duelId: bigint }) => useDuelResultVerification(duelId, PLAYER_A),
      { initialProps: { duelId: FIRST_DUEL }, wrapper },
    );

    act(() => {
      result.current.markOptimistic();
    });

    (mockClient.getContractEvents as Mock).mockImplementation(async () => []);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    // 2 chunked requests per poll, bounded to this duel's window
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(2);

    // Change duelId — polling should reset; state goes to pending
    // (The reset effect runs on duelId change)
    rerender({ duelId: SECOND_DUEL });
    // If state isn't immediately pending due to React's effect timing,
    // we verify by checking that polling stops and starts fresh

    act(() => {
      result.current.markOptimistic();
    });

    // Advance 3s — first poll for SECOND_DUEL
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    // Total: 2 (FIRST_DUEL) + 2 (SECOND_DUEL) = 4
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(4);
  });

  it('re-arms polling with exponential backoff after the attempt cap and logs each exhaustion with a round number', async () => {
    // After 10 failed attempts the fallback used to die for the duel's
    // lifetime. It must log each exhaustion — round-numbered, so repeats are
    // countable in monitoring, not a wall of identical lines — and re-arm
    // with exponential backoff (30 s doubling, 5-min ceiling) until the
    // duel settles.
    const sent = captureLogPosts();

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // Exhaust the 10-attempt cap (3 s initial delay + 4 s intervals).
    for (let i = 0; i < 10; i++) {
      const delay = i === 0 ? 3000 : 4000;
      await act(async () => {
        vi.advanceTimersByTime(delay);
      });
    }

    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(20);
    expect(result.current.state.kind).toBe('optimistic');
    // The exhaustion is observable, and the log carries the re-arm round.
    let exhaustions = sent.filter((s) => s.event === 'duel_polling_exhausted');
    expect(exhaustions).toHaveLength(1);
    expect(exhaustions[0]?.fields).toMatchObject({ rearm: 1 });

    // Nothing restarts before the 30 s re-arm…
    await act(async () => {
      vi.advanceTimersByTime(29_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(20);

    // …but at 30 s the fallback polls again (2 chunked requests per poll).
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(22);
    expect(result.current.state.kind).toBe('optimistic');

    // Re-exhaust the re-armed round: 9 more polls at 4 s → a second,
    // round-numbered exhaustion — the re-arm continues with backoff.
    for (let i = 0; i < 9; i++) {
      await act(async () => {
        vi.advanceTimersByTime(4000);
      });
    }
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(40);
    exhaustions = sent.filter((s) => s.event === 'duel_polling_exhausted');
    expect(exhaustions).toHaveLength(2);
    expect(exhaustions[1]?.fields).toMatchObject({ rearm: 2 });

    // …and the fallback re-arms a third round after the 60 s backoff
    // (30 s × 2^(round-1)), not a flat 30 s again.
    await act(async () => {
      vi.advanceTimersByTime(59_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(40);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(42);
    expect(result.current.state.kind).toBe('optimistic');
  });

  it('an RPC-failing chunk read exhausts through endRound: log + re-arm, not a silent death', async () => {
    // The catch path used to reschedule a bare 4 s timer past the attempt
    // cap, where the top gate killed it silently — polling dead for the
    // duel's lifetime. The cap must funnel through endRound like every
    // other exhaustion (log the round + re-arm with backoff).
    const sent = captureLogPosts();
    (mockClient.getContractEvents as Mock).mockRejectedValue(new Error('rpc down'));

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // 10 failing polls (3 s initial delay + 4 s intervals) — one failing
    // chunk read per poll. The cap funnels through endRound: the exhaustion
    // is logged and a re-arm timer is scheduled, not a bare 4 s reschedule.
    for (let i = 0; i < 10; i++) {
      const delay = i === 0 ? 3000 : 4000;
      await act(async () => {
        vi.advanceTimersByTime(delay);
      });
    }

    const exhaustions = sent.filter((s) => s.event === 'duel_polling_exhausted');
    expect(exhaustions).toHaveLength(1);
    expect(exhaustions[0]?.fields).toMatchObject({ rearm: 1 });
    expect(result.current.state.kind).toBe('optimistic');

    // Nothing restarts before the 30 s backoff…
    await act(async () => {
      vi.advanceTimersByTime(29_000);
    });
    // …and the re-armed round polls again (one failing chunk per poll).
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(11);
  });

  it('an RPC-failing head read (getBlockNumber) exhausts through endRound, not a silent death', async () => {
    // The head read used to sit OUTSIDE the try — a rejection escaped as an
    // unhandled promise, pollingRef stayed true, no log, no re-arm: the same
    // silent death, one line earlier. Every RPC read in the poll body must
    // funnel through the same catch (cap -> endRound: log + backoff re-arm).
    const sent = captureLogPosts();
    (mockClient.getBlockNumber as Mock).mockRejectedValue(new Error('rpc down'));

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // 10 failing polls — one failing head read per poll. The cap must funnel
    // through endRound: logged and re-armed, not dead with pollingRef stuck.
    for (let i = 0; i < 10; i++) {
      const delay = i === 0 ? 3000 : 4000;
      await act(async () => {
        vi.advanceTimersByTime(delay);
      });
    }

    const exhaustions = sent.filter((s) => s.event === 'duel_polling_exhausted');
    expect(exhaustions).toHaveLength(1);
    expect(exhaustions[0]?.fields).toMatchObject({ rearm: 1 });
    expect(result.current.state.kind).toBe('optimistic');

    // The re-armed round polls again at the 30 s backoff (one failing head
    // read per poll).
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(mockClient.getBlockNumber).toHaveBeenCalledTimes(11);
  });

  it('stops re-arming after round 10: the last log carries final: true and no timer follows', async () => {
    // The re-arm used to be perpetual: ~20 eth_getLogs chunk calls + one
    // exhaustion POST every ~70 s per open tab, with no ceiling. After 10
    // rounds the fallback must fire its final log and stop scheduling —
    // an honest stop, not a silent one (~25 min of total coverage).
    const sent = captureLogPosts();

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // Exhaust round 1: 3 s initial delay + 9 more polls at 4 s.
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    for (let i = 0; i < 9; i++) {
      await act(async () => {
        vi.advanceTimersByTime(4000);
      });
    }

    // Rounds 2-10: back off (30 s doubling, 5-min ceiling), then exhaust
    // 9 more polls at 4 s.
    for (let round = 1; round <= 9; round++) {
      await act(async () => {
        vi.advanceTimersByTime(Math.min(30_000 * 2 ** (round - 1), 300_000));
      });
      for (let i = 0; i < 9; i++) {
        await act(async () => {
          vi.advanceTimersByTime(4000);
        });
      }
    }

    // All 10 rounds exhausted: 2 chunked requests per poll × 10 polls ×
    // 10 rounds — and the final log carries rearm: 10 + final: true.
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(200);
    const exhaustions = sent.filter((s) => s.event === 'duel_polling_exhausted');
    expect(exhaustions).toHaveLength(10);
    expect(exhaustions[9]?.fields).toMatchObject({ rearm: 10, final: true });
    expect(result.current.state.kind).toBe('optimistic');

    // Advance far past any possible re-arm delay: no further chunk reads —
    // the fallback is done, not silently dead (a final log exists to prove it).
    await act(async () => {
      vi.advanceTimersByTime(1_000_000);
    });
    expect(mockClient.getContractEvents).toHaveBeenCalledTimes(200);
  });

  it('honors the terminal guard when a watch event lands mid-poll (no verified→mismatch downgrade)', async () => {
    // A poll can be in flight when the watch path settles the duel. The
    // stale chunk's decode must not downgrade the terminal state — the
    // absorbing-state contract applies to both paths.
    let resolveEvents!: (logs: unknown[]) => void;
    (mockClient.getContractEvents as Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveEvents = resolve;
      }),
    );

    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A), {
      wrapper: walletWrapper(),
    });

    act(() => {
      result.current.markOptimistic();
    });

    // First poll starts at ~3 s; its chunk read stays pending.
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    // The watch path confirms PLAYER_A (terminal) while the poll is in
    // flight, and the in-flight chunk then decodes a disagreeing log.
    await act(async () => {
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
      resolveEvents([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('verified');
  });
});
