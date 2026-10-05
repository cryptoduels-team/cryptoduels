/**
 * Effect-based event listener resilience — replaces hand-rolled reconnect
 * schedules, timeout wrappers, circuit breaker, and checkpoint atomicity.
 *
 * F2 of ADR 0009. Plain functions + WeakMap (no Layer/Service).
 * Follows the F1 pattern from effect-rpc-layer.ts.
 *
 * @module effect-listener-resilience
 */
import { Cause, Data, Duration, Effect, Ref, Schedule } from 'effect';
import type { Log } from 'viem';
import {
  CB_INITIAL_STATE,
  type CBInternalState,
  refAutoTransition,
  refIncrementFailure,
  refResetFailureCount,
} from '../infra/cb-state-machine.js';

// ── Typed errors ─────────────────────────────────────────────────────

export class ListenerTimeoutError extends Data.TaggedError('ListenerTimeoutError')<{
  readonly operation: string;
  readonly timeoutMs: number;
}> {}

export class ListenerCircuitOpenError extends Data.TaggedError('ListenerCircuitOpenError')<{
  readonly operation: string;
  readonly failures: number;
}> {}

// ── Circuit breaker state ────────────────────────────────────────────

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

/** @deprecated Re-exported for backwards compatibility; use CBInternalState directly. */
export type ListenerCBState = CBInternalState;

// ── Options ──────────────────────────────────────────────────────────

export interface ListenerResilienceOptions {
  readonly retry?: {
    readonly maxRetries?: number;
    readonly baseDelayMs?: number;
    readonly maxDelayMs?: number;
  };
  readonly timeout?: {
    readonly pollTimeoutMs?: number;
    readonly getLogsTimeoutMs?: number;
  };
  readonly circuitBreaker?: {
    readonly failureThreshold?: number;
    readonly resetTimeoutMs?: number;
    readonly halfOpenMax?: number;
  };
}

// ── Defaults ─────────────────────────────────────────────────────────

export const DEFAULT_RETRY_MAX = 5;
export const DEFAULT_RETRY_BASE_MS = 1_000;
export const DEFAULT_RETRY_MAX_DELAY_MS = 30_000;
export const DEFAULT_CB_FAILURE_THRESHOLD = 3;
export const DEFAULT_CB_RESET_TIMEOUT_MS = 30_000;
export const DEFAULT_CB_HALF_OPEN_MAX = 1;
export const SWEEP_TIMEOUT_MS = 30_000;

// ── WeakMap for CB state ────────────────────────────────────────────

const cbStateMap = new WeakMap<object, Ref.Ref<CBInternalState>>();
const cbOptionsMap = new WeakMap<
  Ref.Ref<CBInternalState>,
  {
    failureThreshold: number;
    resetTimeoutMs: number;
    halfOpenMax: number;
  }
>();

// ── Retry schedule ──────────────────────────────────────────────────

export function buildReconnectSchedule(
  maxRetries: number,
  baseDelayMs: number,
  maxDelayMs: number,
): Schedule.Schedule<unknown> {
  return Schedule.recurs(maxRetries).pipe(
    Schedule.addDelay((meta) =>
      Effect.succeed(
        Duration.millis(
          Math.min(baseDelayMs * 2 ** meta.attempt, maxDelayMs) * (0.5 + Math.random() * 0.5),
        ),
      ),
    ),
  );
}

// ── Timeout wrappers ────────────────────────────────────────────────

export function withTimeout<T>(
  operation: Effect.Effect<T, unknown>,
  timeoutMs: number,
  operationName: string,
): Effect.Effect<T, ListenerTimeoutError | unknown> {
  return operation.pipe(
    Effect.timeout(Duration.millis(timeoutMs)),
    Effect.catchCause((cause) => {
      const err = Cause.squash(cause);
      if (Cause.isTimeoutError(err)) {
        return Effect.fail(new ListenerTimeoutError({ operation: operationName, timeoutMs }));
      }
      return Effect.failCause(cause);
    }),
  );
}

// ── Circuit breaker (unified with infra/cb-state-machine.ts) ──────────

// The infra/cb-state-machine.ts module owns the state transitions:
//   - recordListenerFailure  →  refIncrementFailure
//       CLOSED → OPEN (at threshold), HALF_OPEN → OPEN (probe fail)
//   - recordListenerSuccess  →  refResetFailureCount
//       HALF_OPEN → CLOSED (probe success), any state → failureCount=0
// The listener-specific halfOpenMax cap is stored in a WeakMap keyed by
// the Ref (cb-options), since cb-state-machine has no probe concept.

// ── Helpers ──────────────────────────────────────────────────────────

function getOptions(ref: Ref.Ref<CBInternalState>): {
  failureThreshold: number;
  resetTimeoutMs: number;
  halfOpenMax: number;
} {
  const o = cbOptionsMap.get(ref);
  if (o) return o;
  // Default options — set on the ref so repeated calls skip the WeakMap
  const defaults = {
    failureThreshold: DEFAULT_CB_FAILURE_THRESHOLD,
    resetTimeoutMs: DEFAULT_CB_RESET_TIMEOUT_MS,
    halfOpenMax: DEFAULT_CB_HALF_OPEN_MAX,
  };
  cbOptionsMap.set(ref, defaults);
  return defaults;
}

// ── Public API ───────────────────────────────────────────────────────

export function getListenerCBState(
  key: object,
  options?: Partial<{
    failureThreshold: number;
    resetTimeoutMs: number;
    halfOpenMax: number;
  }>,
): Ref.Ref<CBInternalState> {
  const existing = cbStateMap.get(key);
  if (existing) return existing;
  const ref = Ref.makeUnsafe<CBInternalState>({
    ...CB_INITIAL_STATE,
    state: 'CLOSED',
  });
  cbStateMap.set(key, ref);
  cbOptionsMap.set(ref, {
    failureThreshold: options?.failureThreshold ?? DEFAULT_CB_FAILURE_THRESHOLD,
    resetTimeoutMs: options?.resetTimeoutMs ?? DEFAULT_CB_RESET_TIMEOUT_MS,
    halfOpenMax: options?.halfOpenMax ?? DEFAULT_CB_HALF_OPEN_MAX,
  });
  return ref;
}

export function recordListenerFailure(ref: Ref.Ref<CBInternalState>): void {
  const opts = getOptions(ref);
  refIncrementFailure(ref, opts.failureThreshold, opts.resetTimeoutMs);
}

export function recordListenerSuccess(ref: Ref.Ref<CBInternalState>): void {
  refResetFailureCount(ref);
}

export function checkListenerCB(
  ref: Ref.Ref<CBInternalState>,
): Effect.Effect<void, ListenerCircuitOpenError> {
  refAutoTransition(ref);
  const state = Effect.runSync(Ref.get(ref));
  const opts = getOptions(ref);
  if (state.state === 'OPEN') {
    return Effect.fail(
      new ListenerCircuitOpenError({ operation: 'checkListenerCB', failures: state.failureCount }),
    );
  }
  if (state.state === 'HALF_OPEN' && state.failureCount >= opts.halfOpenMax) {
    return Effect.fail(
      new ListenerCircuitOpenError({ operation: 'checkListenerCB', failures: state.failureCount }),
    );
  }
  return Effect.void;
}

export function getListenerCircuitState(ref: Ref.Ref<CBInternalState>): CBInternalState {
  refAutoTransition(ref);
  return Effect.runSync(Ref.get(ref));
}

// ── Checkpoint atomicity ────────────────────────────────────────────

export function makeCheckpointRef(initial?: bigint): Ref.Ref<bigint> {
  return Ref.makeUnsafe(initial ?? 0n);
}

export async function advanceCheckpointAtomic(
  ref: Ref.Ref<bigint>,
  newBlock: bigint,
): Promise<void> {
  await Effect.runPromise(Ref.update(ref, (current) => (newBlock > current ? newBlock : current)));
}

export function getCheckpoint(ref: Ref.Ref<bigint>): bigint {
  return Effect.runSync(Ref.get(ref));
}

// ── Idempotent event dedup (Effect-native) ──────────────────────────

export function eventKey(log: Log): string {
  return `${log.transactionHash}:${log.logIndex}`;
}

export function deduplicateEvent(seenRef: Ref.Ref<ReadonlySet<string>>, key: string): boolean {
  return Effect.runSync(
    Ref.modify(seenRef, (s: ReadonlySet<string>): readonly [boolean, ReadonlySet<string>] => {
      if (s.has(key)) return [false, s];
      const next = new Set(s);
      next.add(key);
      return [true, next];
    }),
  );
}

// ── Reorg handling ──────────────────────────────────────────────────

export function handleRemovedLogs(logs: Log[], currentCheckpoint: bigint): bigint {
  const removed = logs.filter((l) => l.removed);
  if (removed.length === 0) return currentCheckpoint;
  let best = currentCheckpoint;
  for (const l of removed) {
    const bn = l.blockNumber ?? 0n;
    const parent = bn > 0n ? bn - 1n : 0n;
    if (parent < best) best = parent;
  }
  return best;
}

// ── Orchestration: resilient WS resubscribe ─────────────────────────

export interface ResubscribeDeps {
  readonly subscribe: () => () => void;
  readonly onError: (error: unknown) => void;
}

export async function resilientResubscribe(
  deps: ResubscribeDeps,
  _cbRef: Ref.Ref<CBInternalState>, // fail-fast check lives in the polling tick, not here
  options?: ListenerResilienceOptions,
): Promise<(() => void) | null> {
  const maxRetries = options?.retry?.maxRetries ?? DEFAULT_RETRY_MAX;
  const baseDelayMs = options?.retry?.baseDelayMs ?? DEFAULT_RETRY_BASE_MS;
  const maxDelayMs = options?.retry?.maxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS;
  const result = await Effect.runPromise(
    Effect.try({ try: () => deps.subscribe(), catch: (e) => e }).pipe(
      Effect.tapError((err) => Effect.sync(() => deps.onError(err))),
      Effect.retry(buildReconnectSchedule(maxRetries, baseDelayMs, maxDelayMs)),
      Effect.catch(() => Effect.succeed(null)),
    ),
  );
  return (result as (() => void) | null) ?? null;
}
