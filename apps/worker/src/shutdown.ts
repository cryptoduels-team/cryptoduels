import { flushLogger, logger } from './logger.js';

export interface GracefulShutdownInput {
  signal: string;
  timeoutMs: number;
  steps: () => Promise<void>;
  /** Injectable for tests; defaults to `process.exit`. */
  exit?: (code: number) => void;
}

/** Minimum watchdog timeout in ms — prevents a zero/negative value from
 * arming an immediate force-exit before any drain step runs. */
export const MIN_SHUTDOWN_TIMEOUT_MS = 1_000;

export interface ShutdownHandlerInput {
  timeoutMs: number;
  steps: () => Promise<void>;
  onStart?: (signal: string) => void;
  /** Injectable for tests; defaults to `process.exit`. */
  exit?: (code: number) => void;
}

/**
 * Builds the idempotent shutdown handler: the first signal runs the graceful
 * shutdown once, later signals are ignored.
 */
export function createShutdownHandler(
  input: ShutdownHandlerInput,
): (signal: string) => Promise<void> {
  let isShuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    input.onStart?.(signal);
    await runGracefulShutdown({
      signal,
      timeoutMs: input.timeoutMs,
      steps: input.steps,
      exit: input.exit,
    });
  };
}

/**
 * Runs the graceful shutdown steps under a hard-exit watchdog.
 *
 * The watchdog is disarmed only when `steps` resolves. If a step rejects, the
 * failure is logged and a non-zero exit is forced while the watchdog stays
 * armed, so the orchestrator restarts a clean process instead of leaving a
 * half-shut-down worker alive with no deadline.
 */
export async function runGracefulShutdown(input: GracefulShutdownInput): Promise<void> {
  const exit = input.exit ?? ((code: number) => process.exit(code));

  // Clamp to a positive floor — a zero/negative timeout fires the watchdog
  // immediately and force-exits before any drain step runs.
  const timeoutMs = Math.max(input.timeoutMs, MIN_SHUTDOWN_TIMEOUT_MS);
  if (timeoutMs !== input.timeoutMs) {
    logger.warn('worker:shutdown_timeout_clamped', {
      rawTimeoutMs: input.timeoutMs,
      clampedTo: timeoutMs,
      hint: 'Non-positive shutdown timeout was clamped. Review the caller.',
    });
  }

  const watchdog = setTimeout(() => {
    logger.error('worker:shutdown_watchdog', {
      signal: input.signal,
      msElapsed: timeoutMs,
      hint: 'Graceful shutdown did not complete; forcing exit',
    });
    exit(1);
  }, timeoutMs);
  watchdog.unref();

  try {
    await input.steps();
    logger.info('worker:shutdown_complete', { signal: input.signal });
    // Flush AFTER the final line is queued: the OTLP transport is a worker
    // thread, so records still in its queue die with the process. Without this
    // the last seconds before a restart — exactly the interesting ones — are
    // the ones that never reach the collector.
    flushLogger();
    clearTimeout(watchdog);
    exit(0);
  } catch (error) {
    logger.error('worker:shutdown_failed', {
      signal: input.signal,
      error: error instanceof Error ? error.message : String(error),
      hint: 'Graceful shutdown failed; forcing exit',
    });
    // Same reason as above, and it matters more here: a shutdown that failed is
    // the one a human will go looking for in the logs.
    flushLogger();
    exit(1);
  }
}
