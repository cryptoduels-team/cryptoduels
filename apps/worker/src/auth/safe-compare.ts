/**
 * Constant-time string comparison for security-sensitive equality checks
 * (nonces, tokens, signatures). The implementation is constant-time across
 * BOTH content distribution and length distribution.
 *
 * Why hash-and-compare:
 * The naive `if (a.length !== b.length) return false` short-circuit before
 * `timingSafeEqual` leaks length information via response latency — an
 * attacker who controls the value they send can distinguish "wrong length"
 * from "right length, wrong content" by measuring time. Padding-to-max-len
 * fixes the timing leak but lets the attacker dictate the comparison size
 * (DoS surface: send a 1MB nonce, force the server to allocate and zero a
 * 1MB buffer). Hashing both inputs to a 32-byte SHA-256 digest collapses
 * the comparison to a fixed-size, length-independent operation.
 *
 * Performance: SHA-256 hashes at ~500MB/s on a modern x86 core. For 32-char
 * hex nonces the hash overhead is ~1μs each — negligible vs the ~1ms ECDSA
 * recovery the auth path already performs.
 *
 * Engram #1712 (legacy length-mismatch oracle).
 */

import { createHash, timingSafeEqual } from 'node:crypto';

function digest(input: string): Buffer {
  return createHash('sha256').update(input, 'utf8').digest();
}

export function safeCompare(a: string, b: string): boolean {
  const digestA = digest(a);
  const digestB = digest(b);
  return timingSafeEqual(digestA, digestB);
}
