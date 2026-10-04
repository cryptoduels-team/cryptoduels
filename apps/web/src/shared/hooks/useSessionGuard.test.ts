/**
 * Tests for useSessionGuard — BroadcastChannel duplicate tab detection.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── BroadcastChannel mock ───────────────────────────────────────────

class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  name: string;
  posted: unknown[] = [];

  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }

  postMessage(data: unknown) {
    this.posted.push(data);
  }

  close = vi.fn();
}

describe('useSessionGuard', () => {
  beforeEach(() => {
    vi.resetModules();
    MockBroadcastChannel.instances = [];
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns false initially (no duplicate)', async () => {
    const { useSessionGuard } = await import('./useSessionGuard');
    const { result } = renderHook(() => useSessionGuard());
    expect(result.current).toBe(false);
  });

  it('returns true when TAB_ACK received', async () => {
    const { useSessionGuard } = await import('./useSessionGuard');
    const { result } = renderHook(() => useSessionGuard());

    const instance = MockBroadcastChannel.instances[0];

    act(() => {
      instance.onmessage?.(new MessageEvent('message', { data: { type: 'TAB_ACK' } }));
    });

    expect(result.current).toBe(true);
  });

  it('sends TAB_CHECK on mount', async () => {
    const { useSessionGuard } = await import('./useSessionGuard');
    renderHook(() => useSessionGuard());

    const instance = MockBroadcastChannel.instances[0];
    expect(instance.posted).toContainEqual({ type: 'TAB_CHECK' });
  });

  it('responds with TAB_ACK when TAB_CHECK received', async () => {
    const { useSessionGuard } = await import('./useSessionGuard');
    renderHook(() => useSessionGuard());

    const instance = MockBroadcastChannel.instances[0];

    act(() => {
      instance.onmessage?.(new MessageEvent('message', { data: { type: 'TAB_CHECK' } }));
    });

    expect(instance.posted).toContainEqual({ type: 'TAB_ACK' });
  });

  it('closes BroadcastChannel on unmount', async () => {
    const { useSessionGuard } = await import('./useSessionGuard');
    const { unmount } = renderHook(() => useSessionGuard());
    const instance = MockBroadcastChannel.instances[MockBroadcastChannel.instances.length - 1];
    unmount();
    expect(instance.close).toHaveBeenCalled();
  });

  it('handles missing BroadcastChannel gracefully (returns false)', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);

    const { useSessionGuard } = await import('./useSessionGuard');
    const { result } = renderHook(() => useSessionGuard());

    expect(result.current).toBe(false);
  });
});
