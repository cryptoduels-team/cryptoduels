/**
 * In-flight nonce persistence — Redis-backed crash recovery.
 *
 * On every submit: persist { hash, to, data, maxFee, maxPriorityFee } to
 * Redis with TTL 1h. On crash, SCAN for operator:inflight:* keys and
 * recover. BigInt fields serialized as strings (AGENTS rule).
 */

import type { Redis } from 'ioredis';

const TTL_SECONDS = 3_600; // 1 hour
const KEY_PREFIX = 'operator:inflight:';

export interface InflightEntry {
  readonly hash: `0x${string}`;
  readonly to: `0x${string}`;
  readonly data: `0x${string}`;
  readonly maxFeePerGas: bigint;
  readonly maxPriorityFeePerGas: bigint;
  readonly submittedAt: number;
}

/**
 * Serialize an in-flight entry to JSON string.
 * BigInt → string per docs/product/CONVENTIONS.md (JSON boundary rule).
 */
function serializeEntry(entry: InflightEntry): string {
  return JSON.stringify({
    hash: entry.hash,
    to: entry.to,
    data: entry.data,
    maxFeePerGas: entry.maxFeePerGas.toString(),
    maxPriorityFeePerGas: entry.maxPriorityFeePerGas.toString(),
    submittedAt: entry.submittedAt,
  });
}

/**
 * Deserialize a JSON string back to InflightEntry.
 */
function deserializeEntry(raw: string): InflightEntry {
  const obj = JSON.parse(raw);
  return {
    hash: obj.hash as `0x${string}`,
    to: obj.to as `0x${string}`,
    data: obj.data as `0x${string}`,
    maxFeePerGas: BigInt(obj.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(obj.maxPriorityFeePerGas),
    submittedAt: obj.submittedAt as number,
  };
}

/**
 * Persist an in-flight transaction to Redis with TTL.
 * Key: `operator:inflight:{nonce}`
 */
export async function persistInflight(
  redis: Redis,
  nonce: number,
  entry: InflightEntry,
): Promise<void> {
  const key = `${KEY_PREFIX}${nonce}`;
  await redis.set(key, serializeEntry(entry), 'EX', TTL_SECONDS);
}

/**
 * Recover all in-flight entries from Redis via SCAN.
 * Returns entries with their nonces.
 */
export async function recoverInflight(redis: Redis): Promise<Map<number, InflightEntry>> {
  const entries = new Map<number, InflightEntry>();
  // ioredis returns the cursor as a string, and '0' means "iteration finished".
  // The loop used to continue while the cursor was a string — which is always —
  // so against a real server it scanned forever and startup recovery never
  // returned. A worker restarting after a crash would hang instead of recovering
  // in-flight operator transactions.
  let cursor = '0';

  do {
    const [nextCursor, keys]: [string, string[]] = await redis.scan(
      cursor,
      'MATCH',
      `${KEY_PREFIX}*`,
      'COUNT',
      100,
    );

    for (const key of keys) {
      const nonce = parseInt(key.replace(KEY_PREFIX, ''), 10);
      const raw = await redis.get(key);
      if (raw) {
        entries.set(nonce, deserializeEntry(raw));
      }
    }

    cursor = nextCursor;
  } while (cursor !== '0');

  return entries;
}

/**
 * Remove an in-flight entry by nonce.
 */
export async function clearInflight(redis: Redis, nonce: number): Promise<void> {
  await redis.del(`${KEY_PREFIX}${nonce}`);
}
