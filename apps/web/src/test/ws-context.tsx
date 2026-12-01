/**
 * A real `WsContext.Provider` for tests.
 *
 * Ten suites replaced `useWsContext` with `vi.mock('@/ws/WebSocketProvider')`.
 * That mocks our own source: a change to what the WS context exposes, or to how
 * the provider fills it, failed no test. Supplying the context value is the same
 * seam `WebSocketProvider` fills in production, and it keeps the component under
 * test on its real code path.
 *
 * ```tsx
 * render(<LiveMatchmaking />, { wrapper: wsWrapper({ matchPhase: 'searching' }) });
 * ```
 *
 * The full `WebSocketProvider` is deliberately not mounted: it opens a socket and
 * owns a reducer, which is its own test's subject, not every consumer's setup.
 */
import type { ReactNode } from 'react';
import { WsContext, type WsContextValue } from '@/ws/WebSocketProvider';

/**
 * Build a complete `WsContextValue`.
 *
 * Defaults describe a connected client that is idle and matched to nothing — the
 * state a page sees before the player queues. Override only what the test is
 * about.
 */
export function makeWsValue(overrides: Partial<WsContextValue> = {}): WsContextValue {
  return {
    state: 'connected',
    send: () => {},
    disconnect: () => {},
    subscribe: () => () => {},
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
    commitRequired: null,
    botOffer: null,
    clearForceCancelled: () => {},
    dispatch: () => {},
    ...overrides,
  };
}

/**
 * Overrides for the wrapper: a plain object, or a function read on every render.
 *
 * The function form serves suites that mutate a shared fixture object between
 * renders — the value has to be re-read, not captured once.
 */
export type WsOverrides = Partial<WsContextValue> | (() => Partial<WsContextValue>);

function resolveOverrides(overrides: WsOverrides): Partial<WsContextValue> {
  return typeof overrides === 'function' ? overrides() : overrides;
}

/** A wrapper component that provides the given WS context. */
export function wsWrapper(overrides: WsOverrides = {}) {
  return function WsWrapper({ children }: { children: ReactNode }) {
    return (
      <WsContext.Provider value={makeWsValue(resolveOverrides(overrides))}>
        {children}
      </WsContext.Provider>
    );
  };
}

/**
 * A wrapper whose provider comes from the CURRENT module registry.
 *
 * `importWithMockMode` resets the registry, so a suite that reloads a component
 * also gets a fresh `WsContext`. A wrapper built from the pre-reload graph would
 * provide the old context object and the component would see `null`. Call this
 * after any reload, in the same test.
 */
export async function loadWsWrapper(overrides: WsOverrides = {}) {
  const { WsContext } = await import('@/ws/WebSocketProvider');
  return function ReloadedWsWrapper({ children }: { children: ReactNode }) {
    return (
      <WsContext.Provider value={makeWsValue(resolveOverrides(overrides))}>
        {children}
      </WsContext.Provider>
    );
  };
}
