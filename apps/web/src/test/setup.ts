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
