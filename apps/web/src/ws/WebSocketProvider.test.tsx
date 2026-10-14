/**
 * WebSocketProvider tests — context provision, initial state, exports, reducer dispatch.
 *
 * The provider depends on useWebSocket (heavy: real WS, SIWE, Wagmi) and
 * @tanstack/react-query. We mock both to test the provider shell in isolation.
 */

import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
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
    return {
      state: mockState,
      send: mockSend,
      disconnect: mockDisconnect,
    };
  },
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x0000000000000000000000000000000000000000',
}));

vi.mock('@/shared/lib/query-keys', () => ({
  queryKeys: {
    duels: { all: ['duels'] },
    wallet: { all: ['wallet'] },
  },
}));

vi.mock('@/shared/lib/toast', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// ── Imports (after mocks) ───────────────────────────────────────────────

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { toast } from '@/shared/lib/toast';
import { gameReducer } from './state/game-reducer';
// Internal reducer types live in `state/game-state` — the provider
// re-exports only the small surface external consumers need
// (`DuelResolvedPayload`, `MatchPhase`). Tests import from the source.
import { type GameState, INITIAL_GAME_STATE, type MatchPhase } from './state/game-state';
import { useWsContext, WebSocketProvider } from './WebSocketProvider';

// ── Helpers ─────────────────────────────────────────────────────────────

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(WebSocketProvider, null, children),
    );
  };
}

// ── Tests ───────────────────────────────────────────────────────────────

describe('WebSocketProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState = 'disconnected';
    capturedOnMessage = undefined;
  });

  // ── 1. Renders without crash ──────────────────────────────────────────
  it('1 — renders children without crashing', () => {
    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    // Hook returned without throwing — initial state is 'connecting'
    expect(['connecting', 'authenticating', 'connected', 'disconnected']).toContain(
      result.current.state,
    );
    expect(typeof result.current.send).toBe('function');
  });

  // ── 2. useWsContext throws outside provider ───────────────────────────
  it('2 — useWsContext throws when used outside WebSocketProvider', () => {
    expect(() => {
      renderHook(() => useWsContext());
    }).toThrow('useWsContext must be used inside WebSocketProvider');
  });

  // ── 3. Initial state is idle/disconnected ─────────────────────────────
  it('3 — initial state has matchPhase=idle, state=disconnected, nulls for duel fields', () => {
    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    expect(result.current.state).toBe('disconnected');
    expect(result.current.matchPhase).toBe('idle');
    expect(result.current.activeDuelId).toBeNull();
    expect(result.current.opponent).toBeNull();
    expect(result.current.isOpponentBot).toBe(false);
    expect(result.current.queuePosition).toBeNull();
    expect(result.current.matchedGameType).toBeNull();
    expect(result.current.matchedTierId).toBeNull();
    expect(result.current.duelResult).toBeNull();
    expect(result.current.lastError).toBeNull();
    expect(result.current.pendingGameStart).toBeNull();
    expect(result.current.forceCancelledDuel).toBeNull();
  });

  // ── 4. Connection state propagation ───────────────────────────────────
  it('4 — propagates WS connection state from useWebSocket', () => {
    mockState = 'connected';

    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    expect(result.current.state).toBe('connected');
  });

  // ── 5. Reconnecting state propagation ─────────────────────────────────
  it('5 — propagates reconnecting state', () => {
    mockState = 'reconnecting';

    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    expect(result.current.state).toBe('reconnecting');
  });

  // ── 6. send/disconnect/subscribe/dispatch/clearForceCancelled are exposed ──
  it('6 — exposes send, disconnect, subscribe, dispatch, clearForceCancelled functions', () => {
    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    expect(typeof result.current.send).toBe('function');
    expect(typeof result.current.disconnect).toBe('function');
    expect(typeof result.current.subscribe).toBe('function');
    expect(typeof result.current.dispatch).toBe('function');
    expect(typeof result.current.clearForceCancelled).toBe('function');
  });

  // ── 7. dispatch RESET returns to initial state ────────────────────────
  it('7 — dispatch RESET returns game state to initial', () => {
    const { result } = renderHook(() => useWsContext(), {
      wrapper: makeWrapper(),
    });

    // First, simulate a queue:joined via onMessage to change state
    act(() => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'cid-1',
        payload: { tier: 1, position: 2, gameType: 0 },
      });
    });

    expect(result.current.matchPhase).toBe('searching');

    // Now reset
    act(() => {
      result.current.dispatch({ type: 'RESET' });
    });

    expect(result.current.matchPhase).toBe('idle');
    expect(result.current.queuePosition).toBeNull();
    expect(result.current.activeDuelId).toBeNull();
  });

  // ── 8. ack disposition — defer too-early game_start, ack everything else ──
  it('8a — acks an applied message so the DeliveryManager stops retrying', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    mockSend.mockClear();

    act(() => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'cid-applied',
        payload: { tier: 1, position: 1, gameType: 0 },
      });
    });

    expect(mockSend).toHaveBeenCalledWith({ type: 'ack', correlationId: 'cid-applied' });
  });

  it('8b — does NOT ack a chess:game_start arriving before matched (deferred → retry)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    mockSend.mockClear();

    // Client is idle (never matched): the too-early game_start must be retried
    // by the worker, so the client must NOT ack it.
    act(() => {
      capturedOnMessage?.({
        type: 'chess:game_start',
        correlationId: 'cid-deferred',
        payload: {
          duelId: '43',
          color: 'white',
          opponentAddress: '0x1111111111111111111111111111111111111111',
          timeMs: 600000,
        },
      });
    });

    expect(mockSend).not.toHaveBeenCalledWith({ type: 'ack', correlationId: 'cid-deferred' });
  });

  // ── 8d. Benign error codes — do NOT toast ─────────────────────────────

  it('8d — CHESS_GAME_NOT_FOUND does NOT toast (benign race)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() => {
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.CHESS_GAME_NOT_FOUND },
      });
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('8e — PONG_GAME_NOT_FOUND does NOT toast (benign race)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() => {
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.PONG_GAME_NOT_FOUND },
      });
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('8f — DUEL_NOT_FOUND DOES toast with its description (generic, not benign)', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() => {
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.DUEL_NOT_FOUND },
      });
    });
    expect(toast.error).toHaveBeenCalledWith('Error', 'Duelo no encontrado.');
  });

  it('8g — other error codes DO toast with ERROR_DESCRIPTIONS', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() => {
      capturedOnMessage?.({
        type: 'error',
        payload: { code: WsErrorCode.INTERNAL_ERROR },
      });
    });
    // INTERNAL_ERROR has a localized description in ERROR_DESCRIPTIONS
    expect(toast.error).toHaveBeenCalledWith('Error', 'Error del servidor. Intenta de nuevo.');
  });

  it('8h — unknown error codes fall back to the raw code', () => {
    renderHook(() => useWsContext(), { wrapper: makeWrapper() });
    act(() => {
      capturedOnMessage?.({
        type: 'error',
        payload: { code: 9999 as WsErrorNumber },
      });
    });
    // No entry in ERROR_DESCRIPTIONS → falls back to the raw code string
    expect(toast.error).toHaveBeenCalledWith('Error', '9999');
  });

  it('8c — acks a chess:game_start once the client is matched for that duel', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });

    act(() => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'q',
        payload: { tier: 1, position: 1, gameType: 3 },
      });
    });
    act(() => {
      capturedOnMessage?.({
        type: 'match:found',
        correlationId: 'mf',
        payload: {
          duelId: '43',
          opponent: '0x2222222222222222222222222222222222222222',
          gameType: 3,
          entryAmount: '1000000',
        },
      });
    });
    expect(result.current.matchPhase).toBe('matched');

    mockSend.mockClear();
    act(() => {
      capturedOnMessage?.({
        type: 'chess:game_start',
        correlationId: 'cid-applied-gs',
        payload: {
          duelId: '43',
          color: 'white',
          opponentAddress: '0x2222222222222222222222222222222222222222',
          timeMs: 600000,
        },
      });
    });

    expect(mockSend).toHaveBeenCalledWith({ type: 'ack', correlationId: 'cid-applied-gs' });
  });

  // ── 10. force_cancelled clears active duel from game state ──────────────
  // When the server force-cancels a duel, the game-reducer must clear the
  // active duel and store the force-cancelled info for the banner UI.

  it('10 — duel:force_cancelled clears activeDuel and stores forceCancelledDuel', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });

    // First reach matched state
    act(() => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'q10',
        payload: { tier: 1, position: 1, gameType: 0 },
      });
    });
    act(() => {
      capturedOnMessage?.({
        type: 'match:found',
        correlationId: 'mf10',
        payload: {
          duelId: '42',
          opponent: '0x2222222222222222222222222222222222222222',
          gameType: 0,
          entryAmount: '1000000',
        },
      });
    });
    expect(result.current.activeDuelId).toBe('42');

    // Now force-cancel
    act(() => {
      capturedOnMessage?.({
        type: 'duel:force_cancelled',
        payload: { duelId: '42', reason: 'emergency' },
      });
    });

    expect(result.current.activeDuelId).toBeNull();
    expect(result.current.opponent).toBeNull();
    expect(result.current.isOpponentBot).toBe(false);
    expect(result.current.matchPhase).toBe('idle');
    expect(result.current.duelResult).toBeNull();
    expect(result.current.forceCancelledDuel).toEqual({
      duelId: '42',
      reason: 'emergency',
    });
  });

  // ── 9. Play-again race: RESET_MATCH then a too-early game_start in the same
  //       commit window must NOT be acked (regression for the gameStateRef
  //       staleness HIGH — #2444 adversarial finding). ──────────────────────
  //
  // Scenario: client is matched for duel-A. User clicks Play Again →
  // ws.dispatch(RESET_MATCH) (non-WS, synchronous). The server instantly sends
  // chess:game_start for the NEW duel-B as a WS macrotask BEFORE React commits
  // the RESET_MATCH render. handleMessage must classify game_start against the
  // POST-reset state (idle → DEFER → withhold ack so the worker retries), not
  // the stale matched/duel-A state (→ premature ack → game_start lost → frozen
  // game, escrowed funds).
  //
  // CRITICAL: the RESET_MATCH dispatch and the game_start delivery share ONE
  // act() block. Splitting them flushes the effect between calls, the ref
  // catches up, and the race is hidden — the test would pass on buggy code and
  // pin nothing. Keep them together.
  it('9 — does NOT ack a too-early game_start racing a RESET_MATCH (play-again)', () => {
    const { result } = renderHook(() => useWsContext(), { wrapper: makeWrapper() });

    // Reach matched for duel-A.
    act(() => {
      capturedOnMessage?.({
        type: 'queue:joined',
        correlationId: 'q9',
        payload: { tier: 1, position: 1, gameType: 3 },
      });
    });
    act(() => {
      capturedOnMessage?.({
        type: 'match:found',
        correlationId: 'mf9',
        payload: {
          duelId: '100',
          opponent: '0x3333333333333333333333333333333333333333',
          gameType: 3,
          entryAmount: '1000000',
        },
      });
    });
    expect(result.current.matchPhase).toBe('matched');

    mockSend.mockClear();

    // The race — single act() window: RESET_MATCH (non-WS) then game_start for a
    // fresh duel-B arrive before the React commit reconciles the state ref.
    act(() => {
      result.current.dispatch({ type: 'RESET_MATCH' });
      capturedOnMessage?.({
        type: 'chess:game_start',
        correlationId: 'cid-race-gs',
        payload: {
          duelId: '200',
          color: 'white',
          opponentAddress: '0x4444444444444444444444444444444444444444',
          timeMs: 600000,
        },
      });
    });

    // Withheld: the worker must retry until the client buffers duel-B's start.
    expect(mockSend).not.toHaveBeenCalledWith({ type: 'ack', correlationId: 'cid-race-gs' });
  });
});

// ── Exported type accessibility (compile-time check) ────────────────────
// If these imports compiled, the types are accessible. This test documents that.
describe('WebSocketProvider exports', () => {
  it('exports all public types and constants', () => {
    // Type assertions — if this compiles, the exports are accessible
    const _state: GameState = INITIAL_GAME_STATE;
    const _phase: MatchPhase = 'idle';
    const _reducer: typeof gameReducer = gameReducer;

    // State shape is correct
    expect(_state.activeDuelId).toBeNull();
    expect(_state.matchPhase).toBe('idle');
    expect(_phase).toBe('idle');
    expect(typeof _reducer).toBe('function');
  });

  it('INITIAL_GAME_STATE has correct shape', () => {
    expect(INITIAL_GAME_STATE).toEqual({
      queuePosition: null,
      activeDuelId: null,
      opponent: null,
      isOpponentBot: false,
      matchedGameType: null,
      matchedTierId: null,
      matchPhase: 'idle',
      duelResult: null,
      lastError: null,
      pendingGameStart: null,
      forceCancelledDuel: null,
      pendingPongGameStart: null,
      pongOpponentDisconnect: null,
      lastDuelId: null,
    });
  });
});
