/**
 * Generic retry utility with exponential backoff + decorrelated jitter.
 *
 * Jitter algorithm: decorrelated (AWS recommendation)
 *   delay = min(maxDelay, random_between(baseDelay, previousDelay * 3))
 * This spreads retries more evenly than full jitter and avoids thundering herd.
 *
 * @see https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/
 */
import { randomInt } from 'node:crypto';
import { logger } from '../logger.js';
import { isRetryableError } from './error-classification.js';

export interface RetryOptions {
  /** Maximum number of retry attempts (not counting the first call). Default: 3 */
  readonly maxRetries?: number;
  /** Base delay in ms. Default: 200 */
  readonly baseDelayMs?: number;
  /** Maximum delay in ms. Default: 10_000 */
  readonly maxDelayMs?: number;
  /** Predicate: should this error be retried? Default: isRetryableError */
  readonly shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** Action label for logging. Default: 'retry' */
  readonly action?: string;
  /** AbortSignal for cancellation */
  readonly signal?: AbortSignal;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 10_000;

/**
 * Execute an async function with retry on failure.
 *
 * @example
 * const block = await withRetry(
 *   () => publicClient.getBlockNumber(),
 *   { maxRetries: 3, action: 'getBlockNumber' }
 * );
 * // Uses isRetryableError() as default shouldRetry (allowlist-based).
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    shouldRetry = isRetryableError,
    action = 'retry',
    signal,
  } = options;

  let lastDelay = baseDelayMs;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      // Last attempt — rethrow
      if (attempt === maxRetries) throw error;

      // Check if cancelled
      if (signal?.aborted) throw error;

      // Check if error is retryable
      if (!shouldRetry(error, attempt + 1)) throw error;

      // Decorrelated jitter: random between base and 3x previous delay
      const jitteredDelay = Math.min(maxDelayMs, randomBetween(baseDelayMs, lastDelay * 3));
      lastDelay = jitteredDelay;

      logger.warn(`${action}:retrying`, {
        attempt: attempt + 1,
        maxRetries,
        delayMs: Math.round(jitteredDelay),
        error: error instanceof Error ? error.message : String(error),
      });

      await sleep(jitteredDelay, signal);
    }
  }

  // Unreachable, but TypeScript needs it
  throw new Error(`${action}: exhausted retries`);
}

/**
 * Returns true if an error is a transient network/RPC error (safe to retry).
 *
 * @deprecated Use `isRetryableError()` from `error-classification.js` instead.
 * Kept for backward compatibility with callers that import it directly.
 */
export function isTransientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();

  // Network errors
  if (msg.includes('econnrefused')) return true;
  if (msg.includes('econnreset')) return true;
  if (msg.includes('etimedout')) return true;
  if (msg.includes('socket hang up')) return true;
  if (msg.includes('fetch failed')) return true;

  // HTTP status errors from RPC
  if (msg.includes('429')) return true; // Too Many Requests
  if (msg.includes('502')) return true; // Bad Gateway
  if (msg.includes('503')) return true; // Service Unavailable
  if (msg.includes('504')) return true; // Gateway Timeout

  // viem-specific transient errors
  if (msg.includes('request timeout')) return true;
  if (msg.includes('http request failed')) return true;

  return false;
}

function randomBetween(min: number, max: number): number {
  // crypto-safe: randomInt returns integer in [min, max) — scale to float range
  const range = Math.ceil(max - min);
  if (range <= 0) return min;
  return min + randomInt(range);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}