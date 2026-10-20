import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

// --- WakeLock API mock ---

function createMockSentinel() {
  return {
    released: false,
    release: vi.fn(async function (this: { released: boolean }) {
      this.released = true;
    }),
    type: 'screen' as const,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    onrelease: null,
    dispatchEvent: vi.fn(),
  };
}

describe('useWakeLock', () => {
  let mockSentinel: ReturnType<typeof createMockSentinel>;

  beforeEach(() => {
    mockSentinel = createMockSentinel();

    // Install navigator.wakeLock mock
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: vi.fn(async () => mockSentinel),
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    // Clean up the mock
    Object.defineProperty(navigator, 'wakeLock', {
      value: undefined,
      writable: true,
      configurable: true,
    });
  });

  it('acquires wake lock when enabled and releases on unmount', async () => {
    const { unmount } = renderHook(() => useWakeLock(true));

    // Wait for the async acquire() to complete
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen');

    unmount();

    expect(mockSentinel.release).toHaveBeenCalled();
  });

  it('does not acquire wake lock when enabled is false', async () => {
    renderHook(() => useWakeLock(false));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(navigator.wakeLock.request).not.toHaveBeenCalled();
  });

  it('does not crash when WakeLock API is not available', async () => {
    // Remove wakeLock from navigator
    Object.defineProperty(navigator, 'wakeLock', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    // Should not throw and must leave the page untouched: no acquire attempt, no
    // leaked sentinel. "Does not crash" is only a contract if it is asserted.
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(navigator.wakeLock).toBeUndefined();
  });
});
