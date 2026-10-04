/**
 * Tests for ws-external-store — lightweight external store for per-selector
 * WS state subscriptions via useSyncExternalStore.
 *
 * Usage:
 *   Components call createWsStore(initialValue) to get { subscribe, getSnapshot, set }
 *   then use useSyncExternalStore(store.subscribe, () => store.getSnapshot(selector)).
 *   Only re-renders when the selected slice changes (reference inequality).
 */
import { describe, expect, it, vi } from 'vitest';
import { createWsStore } from './ws-external-store';

describe('WsExternalStore', () => {
  it('WS-EX-1 — returns initial value on first snapshot', () => {
    const store = createWsStore({ a: 1, b: 2 });
    expect(store.getSnapshot()).toEqual({ a: 1, b: 2 });
  });

  it('WS-EX-2 — subscribe fires callback on set', () => {
    const store = createWsStore({ count: 0 });
    const cb = vi.fn();
    const unsubscribe = store.subscribe(cb);
    store.set({ count: 1 });
    expect(cb).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('WS-EX-3 — subscribe does NOT fire when set is called with same reference', () => {
    const store = createWsStore({ count: 0 });
    const cb = vi.fn();
    store.subscribe(cb);
    // Setting the same object reference should not notify
    store.set(store.getSnapshot());
    expect(cb).not.toHaveBeenCalled();
  });

  it('WS-EX-4 — unsubscribe stops callbacks', () => {
    const store = createWsStore({ count: 0 });
    const cb = vi.fn();
    const unsubscribe = store.subscribe(cb);
    unsubscribe();
    store.set({ count: 1 });
    expect(cb).not.toHaveBeenCalled();
  });

  it('WS-EX-5 — multiple subscribers each get notified', () => {
    const store = createWsStore({ x: 0 });
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    store.subscribe(cb1);
    store.subscribe(cb2);
    store.set({ x: 1 });
    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(1);
  });

  it('WS-EX-6 — set with new reference (even deep-equal) triggers notification', () => {
    const store = createWsStore({ items: [1, 2, 3] });
    const cb = vi.fn();
    store.subscribe(cb);
    store.set({ items: [1, 2, 3] }); // New object → new reference
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
