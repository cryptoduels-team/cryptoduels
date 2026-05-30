/**
 * WebSocketProvider tests — context provision, initial state, exports, reducer dispatch.
 *
 * The provider depends on useWebSocket (heavy: real WS, SIWE, Wagmi) and
 * @tanstack/react-query. We mock both to test the provider shell in isolation.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, act } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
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

vi.mock('@/lib/query-keys', () => ({
  queryKeys: {
    duels: { all: ['duels'] },
    wallet: { all: ['wallet'] },
  },
}));

vi.mock('@/shared/lib/toast', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// ── Imports (after mocks) ───────────────────────────────────────────────

import { WebSocketProvider, useWsContext } from './WebSocketProvider';
// Internal reducer types live in `state/game-state` — the provider
// re-exports only the small surface external consumers need
// (`DuelResolvedPayload`, `MatchPhase`). Tests import from the source.
import { type GameState, INITIAL_GAME_STATE, type MatchPhase } from './state/game-state';
import { gameReducer } from './state/game-reducer';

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

    // If we got here without throwing, the provider rendered successfully
    expect(result.current).toBeDefined();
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
});

// ── Exported type accessibility (compile-time check) ────────────────────
// If these imports compiled, the types are accessible. This test documents that.
describe('WebSocketProvider exports', () => {
  it('exports all public types and constants', () => {
    // Type assertions — if this compiles, the exports are accessible
    const _state: GameState = INITIAL_GAME_STATE;
    const _phase: MatchPhase = 'idle';
    const _reducer: typeof gameReducer = gameReducer;

    expect(_state).toBeDefined();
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
      botOfferExpiresInMs: null,
      pendingPongGameStart: null,
      pongOpponentDisconnect: null,
      lastDuelId: null,
    });
  });
});
