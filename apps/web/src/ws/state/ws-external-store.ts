/**
 * Lightweight external store for useSyncExternalStore.
 *
 * Wraps a value with subscribe/getSnapshot/set — the minimal API needed
 * by React's useSyncExternalStore for tearing-safe per-selector subscriptions.
 *
 * Only notifies subscribers when the new value is a different reference
 * (shallow !==). This is intentional: the consumer's selector should produce
 * a new reference only when the relevant slice changes.
 *
 * Usage in WebSocketProvider:
 *   const wsStoreRef = useRef(createWsStore({ ...gameState }));
 *   // On every dispatch: wsStoreRef.current.set({ ...gameState, state, send, ... })
 *   // Consumers: useSyncExternalStore(wsStore.subscribe, () => wsStore.getSnapshot())
 */
export interface WsStore<T> {
  subscribe: (cb: () => void) => () => void;
  getSnapshot: () => T;
  set: (next: T) => void;
}

export function createWsStore<T>(initial: T): WsStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    subscribe: (cb: () => void) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getSnapshot: () => value,
    set: (next: T) => {
      if (next === value) return;
      value = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}
