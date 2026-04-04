/**
 * Chess clock ticker — drives server-authoritative time control.
 *
 * Calls ChessGameManager.tickClocks() every second to detect
 * timeouts. The interval is unref'd so it doesn't keep the
 * process alive during graceful shutdown.
 */

import { logger } from '../logger.js';
import type { ChessGameManager } from './game-manager.js';

const TICK_INTERVAL_MS = 1_000;

export class ClockTicker {
  private interval: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly manager: ChessGameManager) {}

  /** Start the clock ticker. Idempotent — ignores duplicate calls. */
  start(): void {
    if (this.interval) return;

    this.interval = setInterval(() => {
      try {
        this.manager.tickClocks();
      } catch (err) {
        logger.error('chess:clock_tick_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, TICK_INTERVAL_MS);

    // Do not keep the process alive just for clock ticks
    this.interval.unref();

    logger.info('chess:clock_ticker_started', {
      intervalMs: TICK_INTERVAL_MS,
    });
  }

  /** Stop the clock ticker. Safe to call multiple times. */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      logger.info('chess:clock_ticker_stopped');
    }
  }
}
