/**
 * System clock — real-time implementation of `ClockPort`.
 *
 * Uses `Date.now()` and `setTimeout` directly. Injected in production
 * and replaced by a fake in tests.
 */

import type { ClockPort } from '../ports/clock-port.js';

export class SystemClock implements ClockPort {
  now(): number {
    return Date.now();
  }

  async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }
}
