import '@testing-library/jest-dom/vitest';

// jsdom doesn't implement matchMedia (used by MagneticButton, responsive
// hooks, etc.). Returns a MediaQueryList with matches=true for hover queries
// so pointer-driven interactive components (magnetic buttons, hover effects)
// can initialise in tests. Consumer code should already guard touch/devices
// at the environment boundary; the test mock keeps them unblocked.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string) => ({
    matches: query.includes('hover'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

// Ensure the root element declares color-scheme: dark so OS-level controls
// (scrollbars, form elements) render in dark mode. The root layout already
// sets this via Tailwind/globals, but jsdom doesn't parse CSS. We set both
// the attribute and the style so getComputedStyle reads color-scheme: dark.
document.documentElement.style.setProperty('color-scheme', 'dark');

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
