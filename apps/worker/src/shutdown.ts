import { logger } from './logger.js';

export interface GracefulShutdownInput {
  signal: string;
  timeoutMs: number;
  steps: () => Promise<void>;
  /** Injectable for tests; defaults to `process.exit`. */
  exit?: (code: number) => void;
}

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

  const watchdog = setTimeout(() => {
    logger.error('worker:shutdown_watchdog', {
      signal: input.signal,
      msElapsed: input.timeoutMs,
      hint: 'Graceful shutdown did not complete; forcing exit',
    });
    exit(1);
  }, input.timeoutMs);
  watchdog.unref();

  try {
    await input.steps();
    logger.info('worker:shutdown_complete', { signal: input.signal });
    clearTimeout(watchdog);
    exit(0);
  } catch (error) {
    logger.error('worker:shutdown_failed', {
      signal: input.signal,
      error: error instanceof Error ? error.message : String(error),
      hint: 'Graceful shutdown failed; forcing exit',
    });
    exit(1);
  }
}
