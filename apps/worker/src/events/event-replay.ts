/**
 * Event replay wrapper with timeout and error handling.
 *
 * Extracted from EventListener to keep the class under 400 lines.
 */

import { Effect } from 'effect';
import { logger } from '../logger.js';
import { withTimeout } from './effect-listener-resilience.js';

/**
 * Replay events from last processed block to current block.
 *
 * Wraps the inner replay in a timeout and error handler.
 */
export async function replayMissedEvents(
  innerReplay: () => Promise<void>,
  timeoutMs: number,
): Promise<void> {
  try {
    await Effect.runPromise(
      withTimeout(
        Effect.tryPromise({
          try: innerReplay,
          catch: (e) => e,
        }),
        timeoutMs,
        'replay-missed-events',
      ) as Effect.Effect<void, never>,
    );
  } catch (err) {
    logger.error('events:replay_failed_continue_polling', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
