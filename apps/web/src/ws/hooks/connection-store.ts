import { useState, useSyncExternalStore } from 'react';
import type { WsConnectionState } from './useWebSocket.types';

/**
 * Connection-state store consumed via React `useSyncExternalStore`.
 *
 * `createConnectionStore` is the pure store (no React) and is directly
 * unit-testable; `useConnectionState` is the thin React adapter used by
 * `useWebSocket`. One store per hook instance — NEVER a module singleton:
 * two providers ⇒ two sockets ⇒ two independent connection states.
 *
 * Why an external store instead of useState (Wave 6,
 * websocket-client-react/ussync-external-store): the snapshots are primitive
 * strings, so reads are tearing-safe under Concurrent Mode, updates may
 * originate from non-React callbacks (socket handlers, keepalive timers) at
 * any time, and idempotent `set()` suppresses no-op re-render storms.
 */
export interface ConnectionStore {
  get(): WsConnectionState;
  /**
   * Set connection state. Idempotent: an identical state (=== on the string)
   * does not notify subscribers — auth/keepalive paths may re-set the same
   * state and must not cause render storms.
   */
  set(next: WsConnectionState): void;
  /** Subscribe to changes. Returns the unsubscribe function. */
  subscribe(onChange: () => void): () => void;
  /** Current state — referentially stable because it is a primitive string. */
  getSnapshot(): WsConnectionState;
}

type Listener = () => void;

export function createConnectionStore(
  initial: WsConnectionState = 'disconnected',
): ConnectionStore {
  let state: WsConnectionState = initial;
  const listeners = new Set<Listener>();

  return {
    get: () => state,
    set(next: WsConnectionState): void {
      if (state === next) return;
      state = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(onChange: Listener): () => void {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    getSnapshot: () => state,
  };
}

/** Server snapshot: SSR/hydration must never report a live socket. */
function disconnectedSnapshot(): WsConnectionState {
  return 'disconnected';
}

/**
 * React adapter — one store per hook instance, tearing-safe subscription.
 * The returned tuple mirrors `useState` so existing call sites
 * (`setState('connecting')` etc.) keep working unchanged.
 */
export function useConnectionState(): [WsConnectionState, (next: WsConnectionState) => void] {
  // Lazy `useState` initializer, not `useRef`: both guarantee one store per hook
  // instance, but reading `ref.current` during render makes the React Compiler
  // bail out of memoizing this component (react-doctor `refs` rule), so every
  // WebSocket consumer re-rendered more than it should.
  const [store] = useState(() => createConnectionStore('disconnected'));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, disconnectedSnapshot);
  return [state, store.set];
}
