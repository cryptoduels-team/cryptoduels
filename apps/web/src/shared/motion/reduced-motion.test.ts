import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion, usePrefersReducedMotion } from '@/shared/motion/reduced-motion';

/** jsdom does not implement matchMedia; the reduce preference is what we are testing. */
function stubReducedMotion(reduce: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('prefersReducedMotion', () => {
  afterEach(() => {
    delete document.documentElement.dataset.reduceMotion;
    vi.restoreAllMocks();
  });

  it('follows the OS preference when the page does not override it', () => {
    stubReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    stubReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('lets an explicit data-reduce-motion="true" force it on', () => {
    stubReducedMotion(false);
    document.documentElement.dataset.reduceMotion = 'true';
    expect(prefersReducedMotion()).toBe(true);
  });

  it('lets an explicit data-reduce-motion="false" opt back in', () => {
    stubReducedMotion(true);
    document.documentElement.dataset.reduceMotion = 'false';
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('usePrefersReducedMotion — the live subscription', () => {
  afterEach(() => {
    delete document.documentElement.dataset.reduceMotion;
    vi.restoreAllMocks();
  });

  it('re-renders with the new value when the page overrides the preference', async () => {
    // The whole point of the hook is that the value is not captured at mount: this
    // drives the real subscribe path (MutationObserver on data-reduce-motion), not
    // a mocked return value.
    stubReducedMotion(false);
    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(false);

    await act(async () => {
      document.documentElement.dataset.reduceMotion = 'true';
      await Promise.resolve();
    });

    expect(result.current).toBe(true);
  });

  it('follows the OS media query change event', async () => {
    const listeners = new Set<() => void>();
    let matches = false;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return matches && query.includes('prefers-reduced-motion');
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
        dispatchEvent: vi.fn(),
      })),
    });

    const { result } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(false);

    await act(async () => {
      matches = true;
      for (const listener of listeners) listener();
      await Promise.resolve();
    });

    expect(result.current).toBe(true);
  });
});
