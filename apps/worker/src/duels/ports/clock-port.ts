/**
 * Clock port — injectable time source.
 *
 * Replaces `Date.now()` and `setTimeout` inside the duels module so that
 * the creator can be tested with deterministic timestamps and no async timers.
 */

export interface ClockPort {
  /** Current wall-clock time in milliseconds (epoch). */
  now(): number;

  /** Asynchronous sleep that can be faked in tests. */
  sleep(ms: number): Promise<void>;
}
