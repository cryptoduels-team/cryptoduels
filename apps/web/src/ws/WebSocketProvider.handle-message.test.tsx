/**
 * WebSocketProvider — handleMessage flow tests.
 *
 * Sibling of WebSocketProvider.test.tsx (which covers shell + exports).
 * Split for AGENTS.md 400-LoC compliance. Covers:
 *   - WP.8/8b  subscribe lifecycle + clearForceCancelled
 *   - WP.9/9b  subscriber-throw caught (Error + non-Error variants)
 *   - WP.10/10b/11  toast on server error (description + raw-code fallback + chess silence)
 *   - WP.12/13  TanStack Query invalidate (duel:resolved predicate + match:found)
 *   - WP.14  chess:game_start ack drain via deps-less useEffect (state-walk required)
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';

// ── Module mocks (hoisted) ──────────────────────────────────────────────

const mockSend = vi.fn();
const mockDisconnect = vi.fn();
let mockState: WsConnectionState = 'disconnected';
let capturedOnMessage: ((msg: unknown) => void) | undefined;

vi.mock('@/ws/hooks/useWebSocket', () => ({
  useWebSocket: (opts: { onMessage?: (msg: unknown) => void }) => {
    capturedOnMessage = opts.onMessage;
    return { state: mockState, send: mockSend, disconnect: mockDisconnect };
  },
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x0000000000000000000000000000000000000000',
}));

vi.mock('@/shared/lib/query-keys', () => ({
  queryKeys: { duels: { all: ['duels'] }, wallet: { all: ['wallet'] } },
}));

vi.mock('@/shared/lib/toast', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock('@/ws/lib/ws-log', () => {
  // wsLog is a callable with .info/.error properties (severity API).
  // Tests in this file assert calls on the default-error signature only.
  const callable = vi.fn();
  Object.assign(callable, { info: vi.fn(), error: vi.fn() });
  return { wsLog: callable };
});

import { toast } from '@/shared/lib/toast';

import { wsLog } from '@/ws/lib/ws-log';

import { ERROR_DESCRIPTIONS } from './state/game-state';

import { useWsContext, WebSocketProvider } from './WebSocketProvider';

// ── Helpers ─────────────────────────────────────────────────────────────

interface Harness {
  wrapper: ({ children }: { children: ReactNode }) => ReturnType<typeof createElement>;
  queryClient: QueryClient;
  invalidateSpy: ReturnType<typeof vi.spyOn>;
}

function makeHarness(): Harness {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(WebSocketProvider, null, children),
    );
  return { wrapper, queryClient, invalidateSpy };
}

const makeWrapper = () => makeHarness().wrapper;

// ── Tests ───────────────────────────────────────────────────────────────

describe('WebSocketProvider — handleMessage flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState = 'disconnected';
    capturedOnMessage = undefined;
  });

  it('WP.8 — subscribe receives messages; unsubscribe stops delivery', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    const listener = vi.fn();
    let unsubscribe: () => void = () => {};
    act(() => {
      unsubscribe = result.current.subscribe(listener);
    });

    const msg: ServerMessage = { type: 'pong' };
    act(() => capturedOnMessage?.(msg));
    expect(listener).toHaveBeenCalledWith(msg);

    listener.mockClear();
    act(() => unsubscribe());
    act(() => capturedOnMessage?.(msg));
    expect(listener).not.toHaveBeenCalled();
  });

  it('WP.8b — clearForceCancelled() clears the forceCancelledDuel banner', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    // Reducer only sets banner when reason is 'emergency' | 'expired'.
    act(() => {
      capturedOnMessage?.({
        type: 'duel:force_cancelled',
        payload: { duelId: '99', reason: 'emergency' },
      });
    });
    expect(result.current.forceCancelledDuel).not.toBeNull();

    act(() => result.current.clearForceCancelled());
    expect(result.current.forceCancelledDuel).toBeNull();
  });

  it('WP.9 — subscriber that throws Error is caught; wsLog logs subscriber_error', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    const goodListener = vi.fn();
    const badListener = vi.fn(() => {
      throw new Error('boom');
    });
    act(() => {
      result.current.subscribe(badListener);
      result.current.subscribe(goodListener);
    });

    act(() => capturedOnMessage?.({ type: 'pong' }));

    expect(badListener).toHaveBeenCalled();
    expect(goodListener).toHaveBeenCalled();
    expect(wsLog).toHaveBeenCalledWith(
      'ws:subscriber_error',
      expect.objectContaining({ error: 'boom', msgType: 'pong' }),
    );
  });

  it('WP.9b — subscriber throws non-Error (string) → log uses String(err) fallback', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    const badListener = vi.fn(() => {
      throw 'plain-string-error';
    });
    act(() => result.current.subscribe(badListener));

    act(() => capturedOnMessage?.({ type: 'pong' }));

    expect(wsLog).toHaveBeenCalledWith(
      'ws:subscriber_error',
      expect.objectContaining({ error: 'plain-string-error', msgType: 'pong' }),
    );
  });

  it('WP.10 — server "error" with known code → toast.error uses description', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.CHOICE_INVALID },
      } as ServerMessage),
    );
    expect(toast.error).toHaveBeenCalledWith(
      'Error',
      ERROR_DESCRIPTIONS[WsErrorCode.CHOICE_INVALID],
    );
  });

  it('WP.10c — INSUFFICIENT_BALANCE (4024) uses its own description, not RATE_LIMITED', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.INSUFFICIENT_BALANCE },
      } as ServerMessage),
    );
    expect(toast.error).toHaveBeenCalledWith(
      'Error',
      ERROR_DESCRIPTIONS[WsErrorCode.INSUFFICIENT_BALANCE],
    );
  });

  it('WP.10b — error code missing from ERROR_DESCRIPTIONS falls back to raw code', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    // HEARTBEAT_TIMEOUT is NOT in ERROR_DESCRIPTIONS — exercises the `?? code` fallback.
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.HEARTBEAT_TIMEOUT },
      } as ServerMessage),
    );
    // The fallback converts the numeric code to a string for display.
    expect(toast.error).toHaveBeenCalledWith('Error', String(WsErrorCode.HEARTBEAT_TIMEOUT));
  });

  it('WP.11 — CHESS_GAME_NOT_FOUND does NOT trigger toast (expected during chess timeout)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.CHESS_GAME_NOT_FOUND },
      } as ServerMessage),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('WP.11b — PONG_GAME_NOT_FOUND does NOT trigger toast (expected during pong timeout)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.PONG_GAME_NOT_FOUND },
      } as ServerMessage),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('WP.11c — DUEL_NOT_FOUND DOES trigger toast (generic, not benign)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() =>
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.DUEL_NOT_FOUND },
      } as ServerMessage),
    );
    expect(toast.error).toHaveBeenCalledWith('Error', 'Duelo no encontrado.');
  });

  it('WP.12 — duel:resolved invalidates vault balances predicate + duels.all', () => {
    const harness = makeHarness();
    renderHook(() => useWsContext(), { wrapper: harness.wrapper });

    act(() =>
      capturedOnMessage?.({
        type: 'duel:resolved',
        correlationId: 'cid-resolved-1',
        payload: {
          duelId: '42',
          seed: '12345',
          winner: '0xabc' as `0x${string}`,
          gameType: 0,
          resolutionSource: 'vrf',
        },
      }),
    );

    expect(harness.invalidateSpy).toHaveBeenCalledTimes(2);

    const firstCall = harness.invalidateSpy.mock.calls[0]?.[0] as {
      predicate?: (q: { queryKey: unknown }) => boolean;
    };
    expect(typeof firstCall.predicate).toBe('function');

    // Matching shape
    expect(
      firstCall.predicate?.({
        queryKey: [
          'readContract',
          { functionName: 'balances', address: '0x0000000000000000000000000000000000000000' },
        ],
      }),
    ).toBe(true);

    // Negative shapes (key short, wrong fn, wrong address, null params, non-object params)
    expect(firstCall.predicate?.({ queryKey: ['other'] })).toBe(false);
    expect(
      firstCall.predicate?.({
        queryKey: ['readContract', { functionName: 'allowance', address: '0x0' }],
      }),
    ).toBe(false);
    expect(
      firstCall.predicate?.({
        queryKey: ['readContract', { functionName: 'balances', address: '0xdeadbeef' }],
      }),
    ).toBe(false);
    expect(firstCall.predicate?.({ queryKey: ['readContract', null] })).toBe(false);
    expect(firstCall.predicate?.({ queryKey: ['readContract', 'not-an-object'] })).toBe(false);

    expect(harness.invalidateSpy).toHaveBeenNthCalledWith(2, { queryKey: ['duels'] });
  });

  it('WP.12b — duel:resolved with resolutionSource: fallback → info toast', () => {
    renderHook(() => useWsContext(), { wrapper: makeHarness().wrapper });

    act(() =>
      capturedOnMessage?.({
        type: 'duel:resolved',
        correlationId: 'cid-resolved-fb',
        payload: {
          duelId: '99',
          seed: '777',
          winner: '0xdef' as `0x${string}`,
          gameType: 1,
          resolutionSource: 'fallback',
        },
      }),
    );

    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(
      'Duelo resuelto por el sistema',
      'El callback de VRF tardó más de lo habitual. El sistema ha resuelto el duelo de forma justa con un seed generado automáticamente. Ambos jugadores han sido informados.',
    );
  });

  it('WP.12c — duel:resolved with resolutionSource: vrf does NOT show fallback toast', () => {
    renderHook(() => useWsContext(), { wrapper: makeHarness().wrapper });

    act(() =>
      capturedOnMessage?.({
        type: 'duel:resolved',
        correlationId: 'cid-resolved-vrf',
        payload: {
          duelId: '10',
          seed: '42',
          winner: '0xabc' as `0x${string}`,
          gameType: 0,
          resolutionSource: 'vrf',
        },
      }),
    );

    expect(toast.info).not.toHaveBeenCalled();
  });

  it('WP.13 — match:found invalidates duels.all queryKey', () => {
    const harness = makeHarness();
    renderHook(() => useWsContext(), { wrapper: harness.wrapper });
    act(() =>
      capturedOnMessage?.({
        type: 'match:found',
        correlationId: 'cid-match-1',
        payload: {
          duelId: '99',
          opponent: '0xabc' as `0x${string}`,
          gameType: 0,
          entryAmount: '5000000',
        },
      }),
    );
    expect(harness.invalidateSpy).toHaveBeenCalledWith({ queryKey: ['duels'] });
  });

  it('WP.14 — chess:game_start with correlationId triggers ack send via drain effect', async () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });

    // Reducer ignores chess:game_start unless matchPhase === 'matched' &&
    // activeDuelId matches. Walk the state machine first.
    await act(async () => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'cid-q',
        payload: { tier: 1, position: 1, gameType: 1 },
      });
    });
    await act(async () => {
      capturedOnMessage?.({
        type: 'match:found',
        correlationId: 'cid-match',
        payload: {
          duelId: '7',
          opponent: '0xabc' as `0x${string}`,
          gameType: 1,
          entryAmount: '5000000',
        },
      });
    });
    expect(result.current.matchPhase).toBe('matched');
    expect(result.current.activeDuelId).toBe('7');

    // Isolate the chess:game_start ack from prior drain cycles.
    mockSend.mockClear();

    await act(async () => {
      capturedOnMessage?.({
        type: 'chess:game_start',
        correlationId: 'cid-start-1',
        payload: {
          duelId: '7',
          color: 'white',
          opponentAddress: '0xabc' as `0x${string}`,
          timeMs: 300_000,
        },
      });
    });

    expect(mockSend).toHaveBeenCalledWith({ type: 'ack', correlationId: 'cid-start-1' });
  });
});
