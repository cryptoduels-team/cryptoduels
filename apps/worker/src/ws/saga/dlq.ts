/**
 * Dead-letter queue for saga operations that cannot be automatically
 * compensated (e.g., post-resolveDuel failures where USDC was already
 * paid to the winner).
 *
 * DLQ entries are LPUSH'd to `dlq:sagas` and monitored by a background
 * interval that alerts on depth thresholds.
 */

import { logger } from '../../logger.js';

// ── Constants ─────────────────────────────────────────────────────────

/** store key for the saga DLQ. */
export const DLQ_KEY = 'dlq:sagas';

/** DLQ depth warning threshold (depth > 0 triggers warning). */
export const DLQ_WARN_DEPTH = 0;

/** DLQ depth error threshold (depth > 3 triggers error). */
export const DLQ_ERROR_DEPTH = 3;

/** DLQ depth fatal threshold (depth > 10 triggers fatal). */
export const DLQ_FATAL_DEPTH = 10;

/** Monitor interval in milliseconds (60s). */
export const DLQ_MONITOR_INTERVAL_MS = 60_000;

// ── Types ─────────────────────────────────────────────────────────────

/** Entry stored in the DLQ for a saga that needs manual resolution. */
export interface DlqEntry {
  /** Unique saga identifier. */
  sagaId: string;
  /** The step that failed (or the irreversible step that triggered manual resolution). */
  failedStep: string;
  /** Human-readable error/reason. */
  error: string;
  /** Saga context snapshot. */
  context: Record<string, unknown>;
  /** ISO 8601 timestamp of the failure. */
  timestamp: string;
  /** Whether the saga was marked failed-needs-manual (irreversible). */
  irreversible: boolean;
}

// ── DLQ operations ────────────────────────────────────────────────────

/** Minimal store interface for DLQ operations — avoids importing full ioredis type. */
export interface DLQStore {
  lpush(key: string, ...items: string[]): Promise<number>;
  llen(key: string): Promise<number>;
}

/**
 * Enqueue a saga to the dead-letter queue.
 *
 * LPUSHes a JSON entry to `dlq:sagas`. This is called when:
 * - A step after resolveDuel fails (USDC already paid, cannot compensate).
 * - Compensation itself fails and the saga state is corrupted.
 */
export async function enqueueDLQ(
  store: DLQStore,
  sagaId: string,
  reason: string,
  failedStep: string,
  context: Record<string, unknown>,
  irreversible = false,
): Promise<void> {
  const entry: DlqEntry = {
    sagaId,
    failedStep,
    error: reason,
    context,
    timestamp: new Date().toISOString(),
    irreversible,
  };

  await store.lpush(DLQ_KEY, JSON.stringify(entry));

  logger.error('saga:dlq:enqueued', {
    sagaId,
    failedStep,
    irreversible,
    note: 'Manual resolution required',
  });
}

/**
 * Check the current depth of the DLQ.
 *
 * Returns the number of entries in `dlq:sagas` via LLEN.
 */
export async function checkDlqDepth(store: DLQStore): Promise<number> {
  const depth = await store.llen(DLQ_KEY);
  return typeof depth === 'number' ? depth : Number(depth);
}

/**
 * Start a background DLQ monitor that checks depth every 60s.
 *
 * Depth thresholds:
 * - > 0: warning log
 * - > 3: error log (Sentry alert in production)
 * - > 10: fatal log (Sentry critical alert)
 *
 * Returns a cleanup function to stop the monitor.
 */
export function startDlqMonitor(store: DLQStore): () => void {
  const intervalId = setInterval(async () => {
    try {
      const depth = await checkDlqDepth(store);

      if (depth > DLQ_FATAL_DEPTH) {
        logger.error('saga:dlq:critical_depth', {
          depth,
          action: 'dlq_critical_depth',
          note: `${depth} entries in DLQ — immediate manual intervention required`,
        });
      } else if (depth > DLQ_ERROR_DEPTH) {
        logger.error('saga:dlq:high_depth', {
          depth,
          action: 'dlq_high_depth',
          note: `${depth} entries in DLQ — review recommended`,
        });
      } else if (depth > DLQ_WARN_DEPTH) {
        logger.warn('saga:dlq:has_entries', {
          depth,
          note: 'DLQ has entries — monitor for growth',
        });
      }
    } catch (err) {
      logger.error('saga:dlq:monitor_error', {
        error: err instanceof Error ? err.message : String(err),
        note: 'DLQ monitor check failed',
      });
    }
  }, DLQ_MONITOR_INTERVAL_MS);

  // Return cleanup function
  return () => clearInterval(intervalId);
}
