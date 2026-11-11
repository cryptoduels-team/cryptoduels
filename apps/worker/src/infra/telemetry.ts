/**
 * The worker's own duration instrument.
 *
 * One histogram answers the director's question for every operation that
 * matters: `op.duration`, in milliseconds, with `op` and `op.outcome` as
 * attributes. One instrument instead of five keeps cardinality tiny (a handful
 * of op names times two outcomes) and still gives p50/p95/p99 per operation,
 * which is what a percentile needs: averages hide the tail.
 *
 * With no SDK started (telemetry disabled), `@opentelemetry/api` returns a
 * no-op meter and every call here costs a branch — no buffering, no work.
 *
 * @module infra/telemetry
 */

import { type Attributes, type Counter, type Histogram, metrics } from '@opentelemetry/api';

const METER_NAME = 'cryptoduels-worker';

/**
 * Instruments are created lazily, on first record.
 *
 * A meter obtained before a provider is registered would be a no-op object that
 * never upgrades, so creating them at module load would silently record nothing
 * under a provider installed later (tests, or a provider-swapping host). Lazy
 * creation keeps the module honest in both orders.
 */
let instruments: { readonly duration: Histogram; readonly errors: Counter } | undefined;

function getInstruments(): { readonly duration: Histogram; readonly errors: Counter } {
  if (instruments === undefined) {
    const meter = metrics.getMeter(METER_NAME);
    instruments = {
      duration: meter.createHistogram('op.duration', {
        unit: 'ms',
        description: 'Duration of a named worker operation, in milliseconds',
      }),
      errors: meter.createCounter('op.errors', {
        unit: '1',
        description: 'Named worker operations that threw, by operation',
      }),
    };
  }
  return instruments;
}

export type OpOutcome = 'ok' | 'error';

/**
 * The operations this worker measures.
 *
 * A closed union, not a free string: each distinct `op` value is a separate
 * histogram series, so a typo at one call site would split p95 in two and
 * neither half would look wrong. Adding an operation is a one-line change here
 * plus its call site — the compiler then refuses anything else.
 */
export type OpName = 'ws.message' | 'matchmaking.try_match' | 'queue.position_push';

/** Record one observation. Call sites normally use {@link timeOp} instead. */
export function recordOp(
  op: OpName,
  outcome: OpOutcome,
  durationMs: number,
  extra?: Attributes,
): void {
  const { duration, errors } = getInstruments();
  duration.record(durationMs, { op, 'op.outcome': outcome, ...extra });
  if (outcome === 'error') errors.add(1, { op, ...extra });
}

/**
 * Monotonic clock in milliseconds.
 *
 * `performance.now()` is monotonic: it cannot go backwards when the host clock is
 * corrected, which wall time can. A negative duration in a histogram is worse
 * than useless because it drags the percentiles down.
 */
export function nowMs(): number {
  return performance.now();
}

/**
 * Run `fn`, record its duration and outcome, and rethrow on failure.
 *
 * The rethrow matters: an instrument that swallowed errors would change what the
 * worker does, and observability is not allowed to change behaviour.
 */
export async function timeOp<T>(
  op: OpName,
  fn: () => Promise<T> | T,
  extra?: Attributes,
): Promise<T> {
  const startedAt = nowMs();
  try {
    const result = await fn();
    recordOp(op, 'ok', nowMs() - startedAt, extra);
    return result;
  } catch (err) {
    recordOp(op, 'error', nowMs() - startedAt, extra);
    throw err;
  }
}
