/**
 * Effect-based RPC resilience layer — replaces hand-rolled circuit breaker + retry.
 *
 * PUBLIC API must match resilient-rpc.ts: wrapWithResilience + getCircuitState.
 * Plain functions + WeakMap (no Layer/Service — YAGNI single consumer).
 * Ref-based CB state machine, Effect.retry with exponential backoff, Effect.timeout.
 *
 * @module effect-rpc-layer
 */
import { Cause, Data, Duration, Effect, Ref, Schedule } from 'effect';
import type { PublicClient } from 'viem';
import { isRetryableError } from './error-classification.js';
import { CircuitOpenError, type CircuitBreakerOptions } from './circuit-breaker.js';
import type { RetryOptions } from './retry.js';
import { logger } from '../logger.js';

// ── Typed errors ─────────────────────────────────────────────────────

export class RpcTimeoutError extends Data.TaggedError('RpcTimeoutError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause?: string;
}> {}

export class RpcCircuitOpenError extends CircuitOpenError {
  readonly _tag = 'RpcCircuitOpenError' as const;
  readonly method: string;
  readonly attempts: number;

  constructor({ method, attempts }: { readonly method: string; readonly attempts: number }) {
    super('ronin-rpc');
    this.method = method;
    this.attempts = attempts;
  }
}

export class RpcTransientError extends Error {
  override readonly name = 'RpcTransientError';
  readonly _tag = 'RpcTransientError' as const;
  readonly method: string;
  readonly attempts: number;

  constructor({ method, attempts, cause }: { readonly method: string; readonly attempts: number; readonly cause: string }) {
    super(cause);
    this.method = method;
    this.attempts = attempts;
  }
}

export class RpcRevertNotRetriedError extends Data.TaggedError('RpcRevertNotRetriedError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause: string;
}> {}

// ── Circuit breaker state ────────────────────────────────────────────

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CBState {
  state: CircuitState;
  failureCount: number;
  nextAttemptAt: number;
}

// ── Options (legacy NESTED shape + timeoutMs) ────────────────────────

export interface ResilientRpcOptions {
  readonly circuitBreaker?: Partial<CircuitBreakerOptions>;
  readonly retry?: Partial<RetryOptions>;
  readonly timeoutMs?: number;
}

// ── Defaults ─────────────────────────────────────────────────────────

const DEFAULT_CB_FAILURE_THRESHOLD = 5;
const DEFAULT_CB_RESET_TIMEOUT_MS = 30_000;
const DEFAULT_CB_HALF_OPEN_MAX = 2;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_TIMEOUT_MS = 10_000;

// ── WeakMap for CB state ────────────────────────────────────────────

const cbStateMap = new WeakMap<PublicClient, Ref.Ref<CBState>>();

// ── CB state helpers (synchronous via Effect.runSync) ────────────────

function autoTransitionHalfOpen(ref: Ref.Ref<CBState>): void {
  Effect.runSync(Ref.update(ref, (s) => {
    if (s.state === 'OPEN' && Date.now() >= s.nextAttemptAt) {
      return { ...s, state: 'HALF_OPEN' as CircuitState, failureCount: 0 };
    }
    return s;
  }));
}

function incrementFailureAndMaybeOpen(
  ref: Ref.Ref<CBState>,
  threshold: number,
  resetTimeoutMs: number,
): void {
  Effect.runSync(Ref.update(ref, (s) => {
    if (s.state === 'HALF_OPEN') {
      return { state: 'OPEN' as CircuitState, failureCount: 0, nextAttemptAt: Date.now() + resetTimeoutMs };
    }
    const newFailures = s.failureCount + 1;
    if (s.state === 'CLOSED' && newFailures >= threshold) {
      return { state: 'OPEN' as CircuitState, failureCount: 0, nextAttemptAt: Date.now() + resetTimeoutMs };
    }
    return { ...s, failureCount: newFailures };
  }));
}

function resetFailureCount(ref: Ref.Ref<CBState>): void {
  Effect.runSync(Ref.update(ref, (s) => {
    if (s.state === 'HALF_OPEN') return { state: 'CLOSED' as CircuitState, failureCount: 0, nextAttemptAt: 0 };
    return { ...s, failureCount: 0 };
  }));
}

// ── Request pipeline ─────────────────────────────────────────────────

function buildRetrySchedule(maxRetries: number, baseDelayMs: number) {
  return Schedule.exponential(Duration.millis(baseDelayMs)).pipe(
    Schedule.upTo({ times: maxRetries }),
  );
}

function checkCB(
  ref: Ref.Ref<CBState>,
  halfOpenMax: number,
  method: string,
): Effect.Effect<void, RpcCircuitOpenError> {
  return Effect.gen(function* () {
    autoTransitionHalfOpen(ref);
    const cbState = Effect.runSync(Ref.get(ref));
    if (cbState.state === 'OPEN') {
      return yield* Effect.fail(new RpcCircuitOpenError({ method, attempts: 0 }));
    }
    if (cbState.state === 'HALF_OPEN' && cbState.failureCount >= halfOpenMax) {
      return yield* Effect.fail(new RpcCircuitOpenError({ method, attempts: 0 }));
    }
  });
}

function retryRequest(
  originalRequest: PublicClient['request'],
  args: Parameters<PublicClient['request']>[0],
  opts: Parameters<PublicClient['request']>[1] | undefined,
  maxRetries: number,
  baseDelayMs: number,
): Effect.Effect<unknown, unknown> {
  return Effect.tryPromise({
    try: () => originalRequest(args as never, opts as never),
    catch: (e) => e,
  }).pipe(
    Effect.retry({
      while: (err) => isRetryableError(err),
      schedule: buildRetrySchedule(maxRetries, baseDelayMs),
    }),
  );
}

function executeWithRetry(
  originalRequest: PublicClient['request'],
  args: Parameters<PublicClient['request']>[0],
  opts: Parameters<PublicClient['request']>[1] | undefined,
  ref: Ref.Ref<CBState>,
  maxRetries: number,
  baseDelayMs: number,
  halfOpenMax: number,
  threshold: number,
  resetTimeoutMs: number,
): Effect.Effect<unknown, unknown> {
  const method = (args as { method?: string }).method ?? 'unknown';

  return Effect.gen(function* () {
    yield* checkCB(ref, halfOpenMax, method);
    const result = yield* retryRequest(originalRequest, args, opts, maxRetries, baseDelayMs);
    resetFailureCount(ref);
    return result;
  }).pipe(
    Effect.catchCause((cause) => {
      incrementFailureAndMaybeOpen(ref, threshold, resetTimeoutMs);
      return Effect.failCause(cause);
    }),
  );
}

function isTimeoutCause(cause: Cause.Cause<unknown>): boolean {
  const err = Cause.squash(cause);
  return (
    err !== undefined &&
    err !== null &&
    typeof err === 'object' &&
    '_tag' in err &&
    (err as { _tag: string })._tag === 'TimeoutError'
  );
}

// ── Public API ───────────────────────────────────────────────────────

export function wrapWithResilience(
  client: PublicClient,
  options: ResilientRpcOptions = {},
): PublicClient {
  const cbThreshold = options.circuitBreaker?.failureThreshold ?? DEFAULT_CB_FAILURE_THRESHOLD;
  const cbResetMs = options.circuitBreaker?.resetTimeoutMs ?? DEFAULT_CB_RESET_TIMEOUT_MS;
  const halfOpenMax = options.circuitBreaker?.halfOpenMax ?? DEFAULT_CB_HALF_OPEN_MAX;
  const maxRetries = options.retry?.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.retry?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const ref = Ref.makeUnsafe<CBState>({ state: 'CLOSED', failureCount: 0, nextAttemptAt: 0 });
  cbStateMap.set(client, ref);

  const originalRequest = client.request.bind(client);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (client as any).request = async (
    args: Parameters<PublicClient['request']>[0],
    opts?: Parameters<PublicClient['request']>[1],
  ) => {
    const method = (args as { method?: string }).method ?? 'unknown';
    const effect = executeWithRetry(
      originalRequest, args, opts, ref,
      maxRetries, baseDelayMs, halfOpenMax, cbThreshold, cbResetMs,
    );
    const withTimeout = effect.pipe(
      Effect.timeout(Duration.millis(timeoutMs)),
      Effect.catchCause((cause) => {
        if (isTimeoutCause(cause)) {
          return Effect.fail(new RpcTimeoutError({ method, attempts: 0 }));
        }
        return Effect.failCause(cause);
      }),
    );
    return Effect.runPromise(withTimeout);
  };

  logger.info('rpc:resilience_enabled', {
    circuitBreaker: 'ronin-rpc',
    failureThreshold: cbThreshold,
    resetTimeoutMs: cbResetMs,
    maxRetries,
  });

  return client;
}

export function getCircuitState(client: PublicClient): CircuitState | 'unknown' {
  const ref = cbStateMap.get(client);
  if (!ref) return 'unknown';
  autoTransitionHalfOpen(ref);
  const state = Effect.runSync(Ref.get(ref));
  return state.state;
}
