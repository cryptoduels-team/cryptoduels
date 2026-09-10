/**
 * Error classification — isRetryableError and classifyError tests.
 *
 * Verifies that retryable errors are allowlisted and non-retryable errors
 * are denylisted. Uses string matching only — zero dependencies.
 */
import { describe, expect, it } from 'vitest';
import { classifyError, isRetryableError } from './error-classification.js';

// ── isRetryableError ───────────────────────────────────────────────────

describe('isRetryableError', () => {
  describe('retryable (network/RPC transient)', () => {
    it.each([
      'ECONNREFUSED',
      'ECONNRESET',
      'ETIMEDOUT',
      'socket hang up',
      'fetch failed',
      'request timeout',
      'http request failed',
      'getaddrinfo ENOTFOUND dns lookup failed',
      '429 Too Many Requests',
      '502 Bad Gateway',
      '503 Service Unavailable',
      '504 Gateway Timeout',
      '520 Error',
    ])('returns true for: %s', (message) => {
      expect(isRetryableError(new Error(message))).toBe(true);
    });
  });

  describe('non-retryable (deterministic)', () => {
    it.each([
      'execution reverted: INSUFFICIENT_BALANCE',
      'revert',
      'call exception',
      'invalid opcode',
      'nonce too low',
      'nonce has been used',
      'replacement transaction underpriced',
      'insufficient funds for gas',
      'insufficient balance',
      '401 Unauthorized',
      '403 Forbidden',
      'BulkheadRejectedError',
      'broken circuit',
      'circuit breaker open',
    ])('returns false for: %s', (message) => {
      expect(isRetryableError(new Error(message))).toBe(false);
    });
  });

  describe('non-Error values', () => {
    it('returns false for string errors', () => {
      expect(isRetryableError('timeout')).toBe(false);
    });

    it('returns false for numbers', () => {
      expect(isRetryableError(42)).toBe(false);
    });

    it('returns false for null', () => {
      expect(isRetryableError(null)).toBe(false);
    });
  });

  describe('non-retryable takes precedence over retryable', () => {
    it('revert with "timeout" in message is non-retryable', () => {
      // "timeout" is in RETRYABLE_PATTERNS but "revert" in NON_RETRYABLE
      // Non-retryable should win
      expect(isRetryableError(new Error('execution reverted: timeout'))).toBe(false);
    });
  });
});

// ── classifyError ──────────────────────────────────────────────────────

describe('classifyError', () => {
  it('classifies network errors as retryable', () => {
    const result = classifyError(new Error('ECONNREFUSED'));
    expect(result.retryable).toBe(true);
    expect(result.category).toBe('network');
  });

  it('classifies contract revert as non-retryable', () => {
    const result = classifyError(new Error('execution reverted: INSUFFICIENT_BALANCE'));
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('contract-revert');
  });

  it('classifies nonce errors as non-retryable', () => {
    const result = classifyError(new Error('nonce too low'));
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('nonce-error');
  });

  it('classifies auth errors as non-retryable', () => {
    const result = classifyError(new Error('401 Unauthorized'));
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('auth-or-balance');
  });

  it('classifies Bulkhead error as non-retryable', () => {
    const result = classifyError(new Error('BulkheadRejectedError'));
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('circuit-bulkhead');
  });

  it('classifies unknown errors as non-retryable', () => {
    const result = classifyError(new Error('something unexpected'));
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('unknown');
  });

  it('returns non-error for non-Error values', () => {
    const result = classifyError('string error');
    expect(result.retryable).toBe(false);
    expect(result.category).toBe('non-error');
  });
});
