/**
 * System clock — real-time implementation of `ClockPort`.
 *
 * Uses `Date.now()` and `setTimeout` directly. Injected in production and
 * replaced by a fake in tests.
 *
 * It is an object, not a class: it holds no state, has no lifecycle and its
 * only two members are one-liners. A class here would be ceremony.
 */

import type { ClockPort } from '../ports/clock-port.js';

export const systemClock: ClockPort = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
