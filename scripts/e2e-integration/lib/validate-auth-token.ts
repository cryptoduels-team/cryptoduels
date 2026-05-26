/**
 * Constant-time validation of Bearer token in Authorization header.
 *
 * safeCompare implementation is inlined from apps/worker/src/auth/safe-compare.ts
 * (engram #1712) to avoid a cross-package relative import from scripts/ into apps/.
 * The logic is identical: SHA-256 hash both inputs, then timingSafeEqual on the
 * 32-byte digests — collapses length-independent, constant-time comparison.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

function digest(input: string): Buffer {
  return createHash('sha256').update(input, 'utf8').digest();
}

function safeCompare(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

/**
 * Returns true iff the Authorization header exactly matches "Bearer <expectedToken>".
 * Uses constant-time comparison to prevent timing oracles.
 */
export function validateAuthToken(
  headers: Record<string, string | string[] | undefined>,
  expectedToken: string,
): boolean {
  const auth = headers.authorization;
  if (typeof auth !== 'string') return false;
  const prefix = 'Bearer ';
  if (!auth.startsWith(prefix)) return false;
  const provided = auth.slice(prefix.length);
  return safeCompare(provided, expectedToken);
}
