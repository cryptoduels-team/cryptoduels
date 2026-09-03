/**
 * Effect-based RPC resilience layer — replaces hand-rolled circuit breaker + retry.
 *
 * PUBLIC API must match resilient-rpc.ts: wrapWithResilience + getCircuitState.
 *
 * @module effect-rpc-layer
 */
import { Data } from 'effect';
import type { PublicClient } from 'viem';
import type { CircuitBreakerOptions } from './circuit-breaker.js';
import type { RetryOptions } from './retry.js';

// ── Typed errors ─────────────────────────────────────────────────────

export class RpcTimeoutError extends Data.TaggedError('RpcTimeoutError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause?: string;
}> {}

export class RpcCircuitOpenError extends Data.TaggedError('RpcCircuitOpenError')<{
  readonly method: string;
  readonly attempts: number;
}> {}

export class RpcTransientError extends Data.TaggedError('RpcTransientError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause: string;
}> {}

export class RpcRevertNotRetriedError extends Data.TaggedError('RpcRevertNotRetriedError')<{
  readonly method: string;
  readonly attempts: number;
  readonly cause: string;
}> {}

// ── Circuit breaker state ────────────────────────────────────────────

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

// ── Options (legacy NESTED shape + timeoutMs) ────────────────────────

export interface ResilientRpcOptions {
  readonly circuitBreaker?: Partial<CircuitBreakerOptions>;
  readonly retry?: Partial<RetryOptions>;
  readonly timeoutMs?: number;
}

// ── STUB — public API surface ────────────────────────────────────────
// Bodies throw 'not implemented'. Type-compatible with PublicClient.

export function wrapWithResilience(
  _client: PublicClient,
  _options?: ResilientRpcOptions,
): PublicClient {
  throw new Error('not implemented: wrapWithResilience');
}

export function getCircuitState(
  _client: PublicClient,
): CircuitState | 'unknown' {
  throw new Error('not implemented: getCircuitState');
}
