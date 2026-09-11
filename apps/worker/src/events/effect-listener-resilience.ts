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

export interface ListenerCBState {
  readonly state: CircuitState;
  readonly failureCount: number;
  readonly nextAttemptAt: number;
}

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

const cbStateMap = new WeakMap<object, Ref.Ref<ListenerCBState>>();
const cbOptionsMap = new WeakMap<
  Ref.Ref<ListenerCBState>,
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
      if (
        typeof err === 'object' &&
        err !== null &&
        (err as { _tag?: unknown })._tag === 'TimeoutError'
      ) {
        return Effect.fail(new ListenerTimeoutError({ operation: operationName, timeoutMs }));
      }
      return Effect.failCause(cause);
    }),
  );
}

// ── Circuit breaker ─────────────────────────────────────────────────

function autoTransitionHalfOpen(ref: Ref.Ref<ListenerCBState>): void {
  Effect.runSync(
    Ref.update(ref, (s) => {
      if (s.state === 'OPEN' && Date.now() >= s.nextAttemptAt) {
        return { state: 'HALF_OPEN' as CircuitState, failureCount: 0, nextAttemptAt: 0 };
      }
      return s;
    }),
  );
}

function incrementFailureAndMaybeOpen(
  ref: Ref.Ref<ListenerCBState>,
  threshold: number,
  resetTimeoutMs: number,
): void {
  Effect.runSync(
    Ref.update(ref, (s) => {
      if (s.state === 'HALF_OPEN') {
        return {
          state: 'OPEN' as CircuitState,
          failureCount: 0,
          nextAttemptAt: Date.now() + resetTimeoutMs,
        };
      }
      const newFailures = s.failureCount + 1;
      if (s.state === 'CLOSED' && newFailures >= threshold) {
        return {
          state: 'OPEN' as CircuitState,
          failureCount: 0,
          nextAttemptAt: Date.now() + resetTimeoutMs,
        };
      }
      return { ...s, failureCount: newFailures };
    }),
  );
}

export function getListenerCBState(
  key: object,
  options?: Partial<{
    failureThreshold: number;
    resetTimeoutMs: number;
    halfOpenMax: number;
  }>,
): Ref.Ref<ListenerCBState> {
  const existing = cbStateMap.get(key);
  if (existing) return existing;
  const ref = Ref.makeUnsafe<ListenerCBState>({
    state: 'CLOSED',
    failureCount: 0,
    nextAttemptAt: 0,
  });
  cbStateMap.set(key, ref);
  cbOptionsMap.set(ref, {
    failureThreshold: options?.failureThreshold ?? DEFAULT_CB_FAILURE_THRESHOLD,
    resetTimeoutMs: options?.resetTimeoutMs ?? DEFAULT_CB_RESET_TIMEOUT_MS,
    halfOpenMax: options?.halfOpenMax ?? DEFAULT_CB_HALF_OPEN_MAX,
  });
  return ref;
}

export function recordListenerFailure(ref: Ref.Ref<ListenerCBState>): void {
  const opts = cbOptionsMap.get(ref);
  incrementFailureAndMaybeOpen(
    ref,
    opts?.failureThreshold ?? DEFAULT_CB_FAILURE_THRESHOLD,
    opts?.resetTimeoutMs ?? DEFAULT_CB_RESET_TIMEOUT_MS,
  );
}

export function recordListenerSuccess(ref: Ref.Ref<ListenerCBState>): void {
  autoTransitionHalfOpen(ref);
  Effect.runSync(
    Ref.update(ref, (s) => {
      if (s.state === 'HALF_OPEN') {
        return { state: 'CLOSED' as CircuitState, failureCount: 0, nextAttemptAt: 0 };
      }
      return { state: 'CLOSED' as CircuitState, failureCount: 0, nextAttemptAt: s.nextAttemptAt };
    }),
  );
}

export function checkListenerCB(
  ref: Ref.Ref<ListenerCBState>,
): Effect.Effect<void, ListenerCircuitOpenError> {
  autoTransitionHalfOpen(ref);
  const state = Effect.runSync(Ref.get(ref));
  const opts = cbOptionsMap.get(ref);
  const halfOpenMax = opts?.halfOpenMax ?? DEFAULT_CB_HALF_OPEN_MAX;
  if (state.state === 'OPEN') {
    return Effect.fail(
      new ListenerCircuitOpenError({ operation: 'checkListenerCB', failures: state.failureCount }),
    );
  }
  if (state.state === 'HALF_OPEN' && state.failureCount >= halfOpenMax) {
    return Effect.fail(
      new ListenerCircuitOpenError({ operation: 'checkListenerCB', failures: state.failureCount }),
    );
  }
  return Effect.void;
}

export function getListenerCircuitState(ref: Ref.Ref<ListenerCBState>): ListenerCBState {
  autoTransitionHalfOpen(ref);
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
  const seen = Effect.runSync(Ref.get(seenRef));
  if (seen.has(key)) return false;
  Effect.runSync(
    Ref.update(seenRef, (s) => {
      (s as Set<string>).add(key);
      return s;
    }),
  );
  return true;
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
  _cbRef: Ref.Ref<ListenerCBState>, // fail-fast check lives in the polling tick, not here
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
