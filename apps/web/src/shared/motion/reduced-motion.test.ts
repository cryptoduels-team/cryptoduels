import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion } from '@/shared/motion/reduced-motion';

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
