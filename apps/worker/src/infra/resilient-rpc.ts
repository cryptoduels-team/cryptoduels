/**
 * Resilient RPC wrapper — adds circuit breaker + retry to viem PublicClient.
 *
 * Wraps the publicClient's `request` method so that ALL RPC calls automatically
 * go through the circuit breaker and retry logic. This is transparent to callers —
 * existing code like `publicClient.getBlockNumber()` gains resilience for free.
 *
 * CRITICAL distinction:
 * - Network errors (timeout, 429, 502) → retry + circuit breaker
 * - Contract reverts (insufficient balance, wrong state) → pass-through (NOT retried)
 *
 * Reverts are business logic failures, not infrastructure failures.
 * Retrying a revert would be incorrect — the on-chain state won't change.
 */
import type { PublicClient } from 'viem';
import { CircuitBreaker, type CircuitBreakerOptions } from './circuit-breaker.js';
import { withRetry, isTransientError, type RetryOptions } from './retry.js';
import { logger } from '../logger.js';

export interface ResilientRpcOptions {
  /** Circuit breaker configuration */
  readonly circuitBreaker?: Partial<CircuitBreakerOptions>;
  /** Retry configuration for transient errors */
  readonly retry?: Partial<RetryOptions>;
}

const DEFAULT_CB_OPTIONS: CircuitBreakerOptions = {
  name: 'ronin-rpc',
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
  halfOpenMax: 2,
  isFailure: isTransientError,
};

const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  baseDelayMs: 200,
  maxDelayMs: 10_000,
  shouldRetry: (err) => isTransientError(err),
  action: 'rpc',
};

/**
 * Wrap a viem PublicClient with circuit breaker + retry.
 *
 * Returns the same PublicClient reference with its `request` method intercepted.
 * All methods that use `request` internally (getBlockNumber, readContract,
 * simulateContract, getLogs, etc.) automatically gain resilience.
 *
 * @example
 * const resilientClient = wrapWithResilience(publicClient);
 * // All calls now go through circuit breaker + retry:
 * const block = await resilientClient.getBlockNumber();
 */
export function wrapWithResilience(
  client: PublicClient,
  options: ResilientRpcOptions = {},
): PublicClient {
  const cb = new CircuitBreaker({
    ...DEFAULT_CB_OPTIONS,
    ...options.circuitBreaker,
  });

  const retryOpts: RetryOptions = {
    ...DEFAULT_RETRY_OPTIONS,
    ...options.retry,
  };

  // Store the original request method
  const originalRequest = client.request.bind(client);

  // Override request with resilient version.
  // We use `any` because viem's EIP1193RequestFn has complex overloaded generics
  // that don't survive the proxy wrapper. The runtime behavior is correct —
  // the same args go to the same function, just with circuit breaker + retry in between.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (client as any).request = async (args: any, options?: any) => {
    return cb.execute(() =>
      withRetry(
        () => originalRequest(args, options),
        retryOpts,
      ),
    );
  };

  logger.info('rpc:resilience_enabled', {
    circuitBreaker: cb.name,
    failureThreshold: DEFAULT_CB_OPTIONS.failureThreshold,
    resetTimeoutMs: DEFAULT_CB_OPTIONS.resetTimeoutMs,
    maxRetries: retryOpts.maxRetries,
  });

  return client;
}

/** Get the circuit breaker state for monitoring/health checks. */
export function getCircuitState(client: PublicClient): string {
  // The circuit breaker is encapsulated inside the wrapped request.
  // For observability, we'd need to expose it. For now, this is a placeholder.
  // Phase 6 (metrics) will expose this properly via /metricsz.
  return 'unknown';
}
