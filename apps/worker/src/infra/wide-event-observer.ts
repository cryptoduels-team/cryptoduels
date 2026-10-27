/**
 * Wide-event observer seam.
 *
 * A test that proves a log line is a contract ("emits warn with
 * `reaper:refund_overflow` and the duelId") cannot be written by mocking the
 * logger — the mock asserts the call it was told to expect, not the line the
 * worker emits. Observing the real record proves the action, the level, the
 * post-redaction fields and the ambient context, and it survives refactors that
 * change how the logger is reached.
 *
 * Lives in its own module for two reasons: it is a separate concern from the
 * logger's transport configuration (pino, OTLP, redaction), and keeping it inside
 * `logger.ts` pushed that file past the 400-line cap.
 *
 * Hot path (WS handlers, saga steps, operator loop): observers are notified
 * BEFORE the level filter (`WORKER_LOG_LEVEL=off` must not hide an event from an
 * observer) and a throwing observer is swallowed — a logging seam can never break
 * a path that moves funds.
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

/**
 * One wide event as it is about to be serialized.
 *
 * `fields` is the **post-redaction** payload, so an observer sees the same bytes
 * production ships; `context` is the ambient env + request scope that pino binds
 * to the child logger (playerId, correlationId, duelId, command).
 */
export interface WideEventRecord {
  readonly level: LogLevel;
  readonly action: string;
  readonly fields: Record<string, unknown> | undefined;
  readonly context: Record<string, unknown>;
}

export type WideEventObserver = (record: WideEventRecord) => void;

/**
 * In-process observers. Empty in production, which is what makes this seam free:
 * the only cost on the hot path is one `Set.size` read per log call.
 */
const observers = new Set<WideEventObserver>();

/** True when at least one observer is attached — read once per log call. */
export function hasWideEventObservers(): boolean {
  return observers.size > 0;
}

/**
 * Attach an in-process observer and get the detach function back.
 *
 * ```ts
 * const stop = observeWideEvents((event) => events.push(event));
 * try { resolveDuel(...); } finally { stop(); }
 * ```
 */
export function observeWideEvents(observer: WideEventObserver): () => void {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
}

/**
 * Notify every observer, swallowing failures: an observer is diagnostic tooling
 * and must never break the caller.
 */
export function notifyWideEventObservers(record: WideEventRecord): void {
  for (const observe of observers) {
    try {
      observe(record);
    } catch {
      // Deliberately ignored — see the module header.
    }
  }
}
