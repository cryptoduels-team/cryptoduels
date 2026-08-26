/**
 * Deterministic idempotency key generation via SHA-256.
 *
 * Produces a hex string that uniquely identifies an operation so it can be
 * deduplicated on the receiving end. Modeled after Stripe's Idempotency-Key
 * pattern: the caller sends a key, the server checks if that key was already
 * seen, and if so returns the stored result instead of executing again.
 *
 * In CryptoDuels, the key components vary by domain:
 *   - WS messages:  `${playerId}:${correlationId}`
 *   - On-chain events: `${txHash}:${logIndex}`
 *   - VRF callbacks:  `${requestId}:${duelId}`
 *
 * SHA-256 gives a fixed-length (64-byte) hex output regardless of input size,
 * which is both storage-friendly (Redis key) and URL-safe.
 */
import { createHash } from 'node:crypto';

export function generateIdempotencyKey(...components: string[]): string {
  const input = components.join(':');
  return createHash('sha256').update(input, 'utf8').digest('hex');
}
