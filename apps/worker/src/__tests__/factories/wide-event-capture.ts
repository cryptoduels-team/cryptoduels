/**
 * Test factory: observe the real wide events the worker emits.
 *
 * This is the substitute for `vi.mock('../logger.js')`, which the anti-slop
 * standard forbids (docs/testing/TESTING-GUIDELINES.md T1). The difference that
 * matters: a logger mock asserts the call the test itself set up, so it passes
 * while the worker emits nothing, emits a different action, or leaks a field. This
 * observes the record that actually goes to pino — level, action, post-redaction
 * fields and ambient context — so the test proves the contract it claims.
 *
 * Usage (2 lines of setup, no mock):
 *
 * ```ts
 * const capture = captureWideEvents();
 * afterEach(() => capture.stop());
 *
 * it('logs warn when only one player is notified', () => {
 *   handleUndelivered(...);
 *   expect(capture.fields('warn', 'reaper:notification_undelivered')).toEqual([
 *     expect.objectContaining({ duelId: '7' }),
 *   ]);
 * });
 *
 * it('stays silent outside the band', () => {
 *   handleDuel(...);
 *   expect(capture.at('warn')).toHaveLength(0);
 * });
 * ```
 *
 * No vitest import on purpose: the factory stays usable from Node, k6 probes and
 * the e2e stack, and it never couples the production build to the test runner.
 */

import { type LogLevel, observeWideEvents, type WideEventRecord } from '../../logger.js';

export interface WideEventCapture {
  /** Every record observed so far, in emission order. */
  readonly events: readonly WideEventRecord[];
  /** Records for one level, or one level + action. */
  at(level: LogLevel, action?: string): WideEventRecord[];
  /** Payloads only, which is what most assertions need. */
  fields(level: LogLevel, action?: string): Array<Record<string, unknown> | undefined>;
  /** True when at least one matching record was emitted. */
  has(level: LogLevel, action?: string): boolean;
  /** Forget what was observed so far, keeping the observer attached. */
  reset(): void;
  /** Detach the observer. Call it in `afterEach` so nothing leaks between tests. */
  stop(): void;
}

export function captureWideEvents(): WideEventCapture {
  const events: WideEventRecord[] = [];
  const detach = observeWideEvents((record) => {
    events.push(record);
  });

  return {
    get events() {
      return events;
    },
    at(level, action) {
      return events.filter(
        (event) => event.level === level && (action === undefined || event.action === action),
      );
    },
    fields(level, action) {
      return this.at(level, action).map((event) => event.fields);
    },
    has(level, action) {
      return this.at(level, action).length > 0;
    },
    reset() {
      events.length = 0;
    },
    stop: detach,
  };
}
