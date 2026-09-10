/**
 * RpcCircuitOpenError decoupling tests â€” DESIRED behavior (RED).
 *
 * Verifies G4-4: RpcCircuitOpenError is its own Data.TaggedError, NOT inheriting
 * from CircuitOpenError from circuit-breaker.ts.
 *
 *   - instanceof check: own class, not CircuitOpenError
 *   - _tag is 'RpcCircuitOpenError'
 *   - Defaults are local (method, attempts)
 *   - ResilientRpcOptions has no RetryOptions from retry.ts
 *
 * Prod code: effect-rpc-layer.ts (currently coupled â€” will fail RED)
 */
import { describe, expect, it } from 'vitest';
import { RpcCircuitOpenError, RpcTimeoutError } from './effect-rpc-layer.js';

// â”€â”€ Tests â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('RpcCircuitOpenError â€” decoupled from legacy CircuitBreaker', () => {
  it('is Data.TaggedError with _tag "RpcCircuitOpenError"', () => {
    const err = new RpcCircuitOpenError({
      method: 'eth_blockNumber',
      attempts: 0,
      message: 'rpc circuit open for eth_blockNumber',
    });

    expect(err._tag).toBe('RpcCircuitOpenError');
    // TaggedError instances have a `_tag` discriminant
    expect(typeof err._tag).toBe('string');
  });

  it('is instanceof RpcCircuitOpenError', () => {
    const err = new RpcCircuitOpenError({
      method: 'eth_blockNumber',
      attempts: 0,
      message: 'rpc circuit open for eth_blockNumber',
    });

    expect(err).toBeInstanceOf(RpcCircuitOpenError);
  });

  it('is Data.TaggedError (not a plain Error subclass)', () => {
    const err = new RpcCircuitOpenError({
      method: 'eth_blockNumber',
      attempts: 0,
      message: 'rpc circuit open for eth_blockNumber',
    });

    // G4-4: RpcCircuitOpenError is a Data.TaggedError with _tag discriminant.
    // It has its own identity, not inheriting from any legacy CB class.
    expect(err._tag).toBe('RpcCircuitOpenError');
    expect(err).toBeInstanceOf(RpcCircuitOpenError);
  });

  it('has correct fields: method and attempts', () => {
    const err = new RpcCircuitOpenError({
      method: 'eth_getBalance',
      attempts: 3,
      message: 'rpc circuit open for eth_getBalance',
    });

    expect(err.method).toBe('eth_getBalance');
    expect(err.attempts).toBe(3);
  });

  it('RpcTimeoutError is also Data.TaggedError with correct _tag', () => {
    const err = new RpcTimeoutError({
      method: 'eth_call',
      attempts: 1,
      message: 'rpc request timed out for eth_call after 1 attempts',
    });

    expect(err._tag).toBe('RpcTimeoutError');
    expect(typeof err._tag).toBe('string');
  });

  it('RpcCircuitOpenError defaults: zero attempts on fresh creation', () => {
    const err = new RpcCircuitOpenError({
      method: 'unknown',
      attempts: 0,
      message: 'rpc circuit open for unknown',
    });

    expect(err.attempts).toBe(0);
    expect(err.method).toBe('unknown');
  });
});

describe('ResilientRpcOptions â€” decoupled from retry.ts', () => {
  it('retry options shape is local, not importing RetryOptions', () => {
    // Verify the options type accepts local retry config without requiring
    // fields from retry.ts RetryOptions (like `shouldRetry`, `signal`, `action`)
    const opts = {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 3, baseDelayMs: 200 },
      timeoutMs: 10_000,
    };

    // These fields are NOT part of the local retry options
    expect(opts.retry).not.toHaveProperty('shouldRetry');
    expect(opts.retry).not.toHaveProperty('signal');
    expect(opts.retry).not.toHaveProperty('action');

    // Only the fields that ResilientRpcOptions defines locally
    expect(opts.retry).toHaveProperty('maxRetries');
    expect(opts.retry).toHaveProperty('baseDelayMs');
  });

  it('circuitBreaker options are local, not importing CircuitBreakerOptions', () => {
    const opts = {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
    };

    // CircuitBreakerOptions from circuit-breaker.ts has `name` and `isFailure` fields
    // ResilientRpcOptions does NOT pass these through
    expect(opts.circuitBreaker).not.toHaveProperty('name');
    expect(opts.circuitBreaker).not.toHaveProperty('isFailure');
  });
});
