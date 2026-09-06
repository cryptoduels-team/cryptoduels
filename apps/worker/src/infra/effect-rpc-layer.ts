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
import { effectLogger } from './effect-logger.js';
import { isRetryableError } from './error-classification.js';

// ── Typed errors ─────────────────────────────────────────────────────

export class RpcTimeoutError extends Data.TaggedError('RpcTimeoutError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause?: string;
  // Message is required: callers log err.message on the read path; an empty
  // message would make RPC timeout failures invisible in logs.
  readonly message: string;
}> {}

export class RpcCircuitOpenError extends Data.TaggedError('RpcCircuitOpenError')<{
  readonly method: string;
  readonly attempts: number;
  // Message is required: callers log err.message on the read path; an empty
  // message would make RPC circuit-open failures invisible in logs.
  readonly message: string;
}> {}

// ── Circuit breaker state ────────────────────────────────────────────

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CBState {
  state: CircuitState;
  failureCount: number;
  nextAttemptAt: number;
}

// ── Options (local shapes — no imports from bridge files) ────────────

interface LocalCircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly resetTimeoutMs?: number;
  readonly halfOpenMax?: number;
}

interface LocalRetryOptions {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
}

export interface ResilientRpcOptions {
  readonly circuitBreaker?: LocalCircuitBreakerOptions;
  readonly retry?: LocalRetryOptions;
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
  Effect.runSync(
    Ref.update(ref, (s) => {
      if (s.state === 'OPEN' && Date.now() >= s.nextAttemptAt) {
        return { ...s, state: 'HALF_OPEN' as CircuitState, failureCount: 0 };
      }
      return s;
    }),
  );
}

function incrementFailureAndMaybeOpen(
  ref: Ref.Ref<CBState>,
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

function resetFailureCount(ref: Ref.Ref<CBState>): void {
  Effect.runSync(
    Ref.update(ref, (s) => {
      if (s.state === 'HALF_OPEN')
        return { state: 'CLOSED' as CircuitState, failureCount: 0, nextAttemptAt: 0 };
      return { ...s, failureCount: 0 };
    }),
  );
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
      return yield* Effect.fail(
        new RpcCircuitOpenError({
          method,
          attempts: 0,
          message: `rpc circuit open for ${method} — fail-fast (circuit tripped)`,
        }),
      );
    }
    if (cbState.state === 'HALF_OPEN' && cbState.failureCount >= halfOpenMax) {
      return yield* Effect.fail(
        new RpcCircuitOpenError({
          method,
          attempts: 0,
          message: `rpc circuit open for ${method} — half-open probe limit (${halfOpenMax}) reached`,
        }),
      );
    }
  });
}

function retryRequest(
  originalRequest: PublicClient['request'],
  args: Parameters<PublicClient['request']>[0],
  opts: Parameters<PublicClient['request']>[1] | undefined,
  maxRetries: number,
  baseDelayMs: number,
  controllerSignal?: AbortSignal,
  attemptsRef?: Ref.Ref<number>,
): Effect.Effect<unknown, unknown> {
  return Effect.tryPromise({
    // Effect interruption (e.g. Effect.timeout) must abort the underlying HTTP
    // request, not just abandon the pipeline — otherwise the fetch keeps
    // running as an orphan after the caller already got RpcTimeoutError.
    try: (fiberSignal) => {
      if (attemptsRef) Effect.runSync(Ref.update(attemptsRef, (n) => n + 1));
      const fetchOpts = buildFetchOpts(opts, fiberSignal, controllerSignal);
      return originalRequest(args as never, fetchOpts as never);
    },
    catch: (e) => e,
  }).pipe(
    Effect.retry({
      while: (err) => isRetryableError(err),
      schedule: buildRetrySchedule(maxRetries, baseDelayMs),
    }),
  );
}

/**
 * Merge every abort source into one signal: the Effect fiber (interruption),
 * the per-call timeout controller, and any signal the caller passed in opts —
 * dropping the caller's signal would silently un-cancel its own requests.
 */
function buildFetchOpts(
  opts: Parameters<PublicClient['request']>[1] | undefined,
  fiberSignal: AbortSignal,
  controllerSignal?: AbortSignal,
): unknown {
  const callerSignal = (opts as { signal?: AbortSignal } | undefined)?.signal;
  const signals = [fiberSignal, controllerSignal, callerSignal].filter(
    (s): s is AbortSignal => s !== undefined,
  );
  const merged = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
  return opts !== undefined
    ? { ...(opts as unknown as Record<string, unknown>), signal: merged }
    : { signal: merged };
}

function retryWithCB(
  originalRequest: PublicClient['request'],
  args: Parameters<PublicClient['request']>[0],
  opts: Parameters<PublicClient['request']>[1] | undefined,
  ref: Ref.Ref<CBState>,
  maxRetries: number,
  baseDelayMs: number,
  halfOpenMax: number,
  controllerSignal?: AbortSignal,
  attemptsRef?: Ref.Ref<number>,
): Effect.Effect<unknown, unknown> {
  const method = (args as { method?: string }).method ?? 'unknown';
  return Effect.gen(function* () {
    yield* checkCB(ref, halfOpenMax, method);
    const result = yield* retryRequest(
      originalRequest,
      args,
      opts,
      maxRetries,
      baseDelayMs,
      controllerSignal,
      attemptsRef,
    );
    resetFailureCount(ref);
    return result;
  });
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
  controllerSignal?: AbortSignal,
  attemptsRef?: Ref.Ref<number>,
): Effect.Effect<unknown, unknown> {
  return retryWithCB(
    originalRequest,
    args,
    opts,
    ref,
    maxRetries,
    baseDelayMs,
    halfOpenMax,
    controllerSignal,
    attemptsRef,
  ).pipe(
    Effect.catchCause((cause) => {
      incrementFailureAndMaybeOpen(ref, threshold, resetTimeoutMs);
      return Effect.failCause(cause);
    }),
  );
}

function isTimeoutCause(cause: Cause.Cause<unknown>): boolean {
  const err = Cause.squash(cause);
  return (
    typeof err === 'object' && err !== null && (err as { _tag?: unknown })._tag === 'TimeoutError'
  );
}

// ── Typed writable view (replaces `as any`) ─────────────────────────

type MutableClient = PublicClient & {
  request: (...args: Parameters<PublicClient['request']>) => Promise<unknown>;
};

// ── Resilient request factory ───────────────────────────────────────

interface ResilientRequestOpts {
  maxRetries: number;
  baseDelayMs: number;
  halfOpenMax: number;
  cbThreshold: number;
  cbResetMs: number;
  timeoutMs: number;
}

function wrapWithTimeout(
  effect: Effect.Effect<unknown, unknown>,
  timeoutMs: number,
  method: string,
  controller: AbortController,
  attemptsRef?: Ref.Ref<number>,
): Effect.Effect<unknown, unknown> {
  return effect.pipe(
    Effect.timeout(Duration.millis(timeoutMs)),
    Effect.catchCause((cause) => {
      if (isTimeoutCause(cause)) {
        controller.abort();
        const attempts = attemptsRef ? Effect.runSync(Ref.get(attemptsRef)) : 0;
        return Effect.fail(
          new RpcTimeoutError({
            method,
            attempts,
            message: `rpc request timed out for ${method} after ${attempts} attempts`,
          }),
        );
      }
      return Effect.failCause(cause);
    }),
  );
}

function createResilientRequest(
  originalRequest: PublicClient['request'],
  ref: Ref.Ref<CBState>,
  opts: ResilientRequestOpts,
) {
  return ((args: unknown, callOpts?: unknown) => {
    const method = (args as { method?: string }).method ?? 'unknown';
    const controller = new AbortController();
    const attemptsRef = Ref.makeUnsafe(0);
    const effect = executeWithRetry(
      originalRequest,
      args as Parameters<PublicClient['request']>[0],
      callOpts as Parameters<PublicClient['request']>[1] | undefined,
      ref,
      opts.maxRetries,
      opts.baseDelayMs,
      opts.halfOpenMax,
      opts.cbThreshold,
      opts.cbResetMs,
      controller.signal,
      attemptsRef,
    );
    const withTimeout = wrapWithTimeout(effect, opts.timeoutMs, method, controller, attemptsRef);
    // Defense-in-depth: the fallback timer aborts the controller even if fiber
    // interruption alone did not reach the underlying transport (e.g. detached
    // promise consumers). With controller.signal threaded into the pipeline
    // (unlike the pre-review wiring), this abort is now observable by the fetch.
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs + 100);
    return Effect.runPromise(withTimeout).finally(() => clearTimeout(timer)) as ReturnType<
      PublicClient['request']
    >;
  }) as PublicClient['request'];
}

function resolveResilienceOptions(options: ResilientRpcOptions): ResilientRequestOpts {
  return {
    cbThreshold: options.circuitBreaker?.failureThreshold ?? DEFAULT_CB_FAILURE_THRESHOLD,
    cbResetMs: options.circuitBreaker?.resetTimeoutMs ?? DEFAULT_CB_RESET_TIMEOUT_MS,
    halfOpenMax: options.circuitBreaker?.halfOpenMax ?? DEFAULT_CB_HALF_OPEN_MAX,
    maxRetries: options.retry?.maxRetries ?? DEFAULT_MAX_RETRIES,
    baseDelayMs: options.retry?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  };
}

function logResilienceEnabled(opts: ResilientRequestOpts): void {
  Effect.runSync(
    effectLogger.info('rpc:resilience_enabled', {
      circuitBreaker: 'ronin-rpc',
      failureThreshold: opts.cbThreshold,
      resetTimeoutMs: opts.cbResetMs,
      maxRetries: opts.maxRetries,
    }),
  );
}

// ── Public API ───────────────────────────────────────────────────────

export function wrapWithResilience(
  client: PublicClient,
  options: ResilientRpcOptions = {},
): PublicClient {
  const opts = resolveResilienceOptions(options);

  const ref = Ref.makeUnsafe<CBState>({ state: 'CLOSED', failureCount: 0, nextAttemptAt: 0 });
  cbStateMap.set(client, ref);

  const originalRequest = client.request.bind(client);
  // viem marks `request` readonly in its types, so a double cast through a
  // writable view is the only way to intercept it while keeping the exact
  // PublicClient reference (callers hold the same object).
  const mutable = client as unknown as MutableClient;
  mutable.request = createResilientRequest(originalRequest, ref, opts);

  logResilienceEnabled(opts);

  return client;
}

export function getCircuitState(client: PublicClient): CircuitState | 'unknown' {
  const ref = cbStateMap.get(client);
  if (!ref) return 'unknown';
  autoTransitionHalfOpen(ref);
  return Effect.runSync(Effect.map(Ref.get(ref), (s) => s.state));
}
