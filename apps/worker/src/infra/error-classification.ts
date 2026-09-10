/**
 * Error classification for retry decisions.
 *
 * Classifies errors as retryable or not, using an allowlist approach:
 * only explicitly known transient errors are retryable.
 * Everything else (especially contract reverts, nonce issues, auth failures)
 * is non-retryable by default.
 *
 * Reuses the existing isTransientError() from retry.ts for backward compat,
 * but this is the primary classification function for new callers.
 */

// ── Retryable errors (network/RPC transient failures) ─────────────────

const RETRYABLE_PATTERNS = [
  // Network errors
  'econnrefused',
  'econnreset',
  'etimedout',
  'socket hang up',
  'fetch failed',
  'request timeout',
  'http request failed',
  'dns',
  'timeout',
  // HTTP status errors from RPC
  '429', // Too Many Requests
  '502', // Bad Gateway
  '503', // Service Unavailable
  '504', // Gateway Timeout
  '520', // Cloudflare generic error
] as const;

// ── Non-retryable errors (deterministic failures) ─────────────────────

const NON_RETRYABLE_PATTERNS = [
  // Contract failures
  'execution reverted',
  'revert',
  'call exception',
  'invalid opcode',
  // Nonce errors
  'nonce too low',
  'nonce has been used',
  'replacement transaction underpriced',
  // Auth / balance
  'insufficient funds',
  'insufficient balance',
  '401',
  '403',
  'unauthorized',
  // Bulkhead / circuit breaker
  'bulkhead',
  'broken circuit',
  'circuit breaker',
  'circuit open',
] as const;

/**
 * Classify an error as retryable.
 *
 * Uses allowlist: only explicitly known transient errors are retryable.
 * Non-retryable patterns (reverts, nonce, auth) take precedence.
 */
export function isRetryableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();

  // Non-retryable patterns take precedence (check these first)
  for (const pattern of NON_RETRYABLE_PATTERNS) {
    if (msg.includes(pattern)) return false;
  }

  // Retryable patterns (allowlist)
  for (const pattern of RETRYABLE_PATTERNS) {
    if (msg.includes(pattern)) return true;
  }

  return false;
}

/** Returns a structured classification of the error. */
export function classifyError(error: unknown): { retryable: boolean; category: string } {
  if (!(error instanceof Error)) return { retryable: false, category: 'non-error' };

  const msg = error.message.toLowerCase();

  // Check non-retryable patterns first
  for (const pattern of NON_RETRYABLE_PATTERNS) {
    if (msg.includes(pattern)) {
      return { retryable: false, category: classifyByPattern(pattern) };
    }
  }

  // Check retryable patterns
  for (const pattern of RETRYABLE_PATTERNS) {
    if (msg.includes(pattern)) {
      return { retryable: true, category: classifyByPattern(pattern) };
    }
  }

  return { retryable: false, category: 'unknown' };
}

function classifyByPattern(pattern: string): string {
  if (
    pattern.includes('revert') ||
    pattern.includes('call exception') ||
    pattern.includes('invalid opcode')
  )
    return 'contract-revert';
  if (pattern.includes('nonce')) return 'nonce-error';
  if (pattern.includes('insufficient') || pattern === '401' || pattern === '403')
    return 'auth-or-balance';
  if (pattern.includes('bulkhead') || pattern.includes('circuit')) return 'circuit-bulkhead';
  if (pattern === '429') return 'rate-limited';
  if (pattern === '502' || pattern === '503' || pattern === '504' || pattern === '520')
    return 'server-error';
  if (pattern.includes('econn') || pattern.includes('fetch') || pattern.includes('timeout'))
    return 'network';
  if (pattern.includes('dns')) return 'dns';
  return 'unknown';
}
