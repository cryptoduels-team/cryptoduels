import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createConnectionStore, useConnectionState } from './connection-store';

describe('connection-store', () => {
  it('initial state is the value passed to createConnectionStore', () => {
    const store = createConnectionStore('connecting');
    expect(store.getSnapshot()).toBe('connecting');
    expect(store.get()).toBe('connecting');
  });

  it('set notifies subscribers on state change', () => {
    const store = createConnectionStore('disconnected');
    const fn = vi.fn();
    store.subscribe(fn);
    store.set('connected');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('set same state (===) is idempotent — exactly one notification', () => {
    const store = createConnectionStore('disconnected');
    const fn = vi.fn();
    store.subscribe(fn);
    store.set('disconnected');
    store.set('disconnected');
    store.set('connected');
    store.set('connected');
    // Four set() calls, but only two *state changes*:
    // disconnected→disconnected (no-op), disconnected→connected,
    // connected→connected (no-op) — the third set is a no-op too.
    // Total state changes: 2 (first disconnect is no-op, first connect changes,
    // second connect is no-op). Wait — let's count carefully:
    // 1. set('disconnected') → no change → fn NOT called
    // 2. set('disconnected') → no change → fn NOT called
    // 3. set('connected') → change → fn called (1)
    // 4. set('connected') → no change → fn NOT called
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('getSnapshot reflects current state after set', () => {
    const store = createConnectionStore('disconnected');
    store.set('connecting');
    expect(store.getSnapshot()).toBe('connecting');
    store.set('authenticating');
    expect(store.getSnapshot()).toBe('authenticating');
    store.set('connected');
    expect(store.getSnapshot()).toBe('connected');
  });

  it('set before subscribe: getSnapshot still returns the value', () => {
    const store = createConnectionStore('disconnected');
    store.set('connecting');
    // No subscriber yet — just verify getSnapshot works
    expect(store.getSnapshot()).toBe('connecting');
  });

  it('unsubscribe removes the listener', () => {
    const store = createConnectionStore('disconnected');
    const fn = vi.fn();
    const unsub = store.subscribe(fn);
    unsub();
    store.set('connected');
    expect(fn).not.toHaveBeenCalled();
  });

  it('multiple independent stores do not cross-notify', () => {
    const storeA = createConnectionStore('disconnected');
    const storeB = createConnectionStore('disconnected');
    const fnA = vi.fn();
    const fnB = vi.fn();
    storeA.subscribe(fnA);
    storeB.subscribe(fnB);
    storeA.set('connected');
    expect(fnA).toHaveBeenCalledTimes(1);
    expect(fnB).not.toHaveBeenCalled();
    storeB.set('connected');
    expect(fnB).toHaveBeenCalledTimes(1);
  });

  it('multiple subscribers are all notified on state change', () => {
    const store = createConnectionStore('disconnected');
    const fnA = vi.fn();
    const fnB = vi.fn();
    store.subscribe(fnA);
    store.subscribe(fnB);
    store.set('connected');
    expect(fnA).toHaveBeenCalledTimes(1);
    expect(fnB).toHaveBeenCalledTimes(1);
  });

  it('removed subscriber is NOT notified after unsubscribe', () => {
    const store = createConnectionStore('disconnected');
    const fnA = vi.fn();
    const fnB = vi.fn();
    const unsubA = store.subscribe(fnA);
    store.subscribe(fnB);
    unsubA();
    store.set('connected');
    expect(fnA).not.toHaveBeenCalled();
    expect(fnB).toHaveBeenCalledTimes(1);
  });

  it('get() and getSnapshot() are equivalent', () => {
    const store = createConnectionStore('disconnected');
    store.set('connecting');
    expect(store.get()).toBe(store.getSnapshot());
  });

  // Isolation: two independent store instances never cross-notify.
  // This is the core guarantee that makes useSyncExternalStore-safe
  // per-hook-instance storage work (no module singleton leak).
  it('isolation: two stores never cross-notify and track independently', () => {
    const storeA = createConnectionStore('disconnected');
    const storeB = createConnectionStore('disconnected');
    const fnA = vi.fn();
    const fnB = vi.fn();
    storeA.subscribe(fnA);
    storeB.subscribe(fnB);

    // Advance storeA through the full lifecycle
    storeA.set('connecting');
    storeA.set('authenticating');
    storeA.set('connected');

    // storeB is still at initial — no cross-notification
    expect(fnA).toHaveBeenCalledTimes(3);
    expect(fnB).not.toHaveBeenCalled();
    expect(storeB.getSnapshot()).toBe('disconnected');

    // Advance storeB independently
    storeB.set('connecting');
    storeB.set('connected');
    expect(storeB.getSnapshot()).toBe('connected');

    expect(fnA).toHaveBeenCalledTimes(3);
    expect(fnB).toHaveBeenCalledTimes(2);
    expect(storeA.getSnapshot()).toBe('connected');
  });
});

// ---------------------------------------------------------------------------
// React adapter — useConnectionState
// ---------------------------------------------------------------------------

describe('useConnectionState', () => {
  it('exposes store state and updates it through the returned setter', () => {
    const { result } = renderHook(() => useConnectionState());
    expect(result.current[0]).toBe('disconnected');

    act(() => {
      result.current[1]('connecting');
    });
    expect(result.current[0]).toBe('connecting');
  });

  it('idempotent set does not trigger a re-render', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useConnectionState();
    });
    const before = renders;

    act(() => {
      result.current[1]('disconnected');
    });
    expect(renders).toBe(before);
  });

  it('two hook instances keep independent stores', () => {
    const a = renderHook(() => useConnectionState());
    const b = renderHook(() => useConnectionState());

    act(() => {
      a.result.current[1]('connected');
    });

    expect(a.result.current[0]).toBe('connected');
    expect(b.result.current[0]).toBe('disconnected');
  });

  // Pins the behaviour the useState-instead-of-useRef refactor must preserve:
  // the store is created once per hook instance and survives re-renders, and the
  // returned setter keeps its identity (callers pass it into effect deps).
  it('keeps the same store and setter across re-renders', () => {
    const seen = new Set<unknown>();
    const { result, rerender } = renderHook(
      ({ tag }: { tag: string }) => {
        void tag;
        const tuple = useConnectionState();
        seen.add(tuple[1]);
        return tuple;
      },
      { initialProps: { tag: 'a' } },
    );

    act(() => {
      result.current[1]('connected');
    });
    rerender({ tag: 'b' });

    expect(seen.size).toBe(1);
    expect(result.current[0]).toBe('connected');
  });
});
