import '@testing-library/jest-dom/vitest';

// ResizeObserver polyfill — jsdom doesn't ship it, but cmdk + several Radix
// primitives (Popover, Tooltip, ScrollArea) instantiate one at mount time and
// crash with "ResizeObserver is not defined" otherwise. A no-op stub is enough
// for unit tests; nothing here reads measurements.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Element.scrollIntoView polyfill — same story: jsdom skips it but cmdk
// calls it when auto-scrolling the selected option into view. No-op is safe
// because we never assert scroll position in unit tests.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView() {};
}

// jsdom scrolls are a no-op. Polyfill scrollTo so tests that read back
// scrollX/scrollY (e.g. scroll-restoration) see real values instead of
// staying at their jsdom defaults (0, 0). The polyfill uses a simple
// property-backed approach that works alongside the test's own
// Object.defineProperty overrides.
Object.defineProperty(window, 'scrollTo', {
  writable: true,
  configurable: true,
  value: function scrollTo(x: number, y: number) {
    // Use Object.defineProperty so the assignment works even in tests that
    // have also redefined scrollX/scrollY as data properties.
    Object.defineProperty(window, 'scrollX', {
      writable: true,
      configurable: true,
      value: x,
    });
    Object.defineProperty(window, 'scrollY', {
      writable: true,
      configurable: true,
      value: y,
    });
  },
});
