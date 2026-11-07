import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  prefersReducedMotion,
  smoothScrollToElement,
  smoothScrollToTop,
} from '@/shared/lib/smooth-scroll';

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

describe('smoothScrollToTop / smoothScrollToElement', () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollTo = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollTo,
    });
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1200, writable: true });
  });

  afterEach(() => {
    delete document.documentElement.dataset.reduceMotion;
    vi.restoreAllMocks();
  });

  it('asks the browser for a smooth scroll when motion is allowed', () => {
    stubReducedMotion(false);
    smoothScrollToTop();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('jumps instead of travelling when the user asked for less motion', () => {
    stubReducedMotion(true);
    smoothScrollToTop();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });

  it('does nothing when the page is already at the top', () => {
    stubReducedMotion(false);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    smoothScrollToTop();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls to an element by id, honouring the preference', () => {
    stubReducedMotion(true);
    const target = document.createElement('div');
    target.id = 'como-funciona';
    target.getBoundingClientRect = () => ({ top: 400 }) as DOMRect;
    document.body.append(target);

    smoothScrollToElement('como-funciona');

    expect(scrollTo).toHaveBeenCalledWith({ top: 1600, behavior: 'auto' });
    target.remove();
  });

  it('does nothing when the target is missing', () => {
    stubReducedMotion(false);
    smoothScrollToElement('no-existe');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
