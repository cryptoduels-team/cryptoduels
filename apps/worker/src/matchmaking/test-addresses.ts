/**
 * Test-only address constants for matchmaking tests.
 *
 * Production code in `packages/shared/src/validation/normalize-address.ts`
 * requires exactly 40 hex nibbles (20 bytes). These constants derive from
 * the original short-placeholder tags (`0xaaa`, `0xbbb`, etc.) by padding
 * each hex body to exactly 40 nibbles with trailing zeros.
 *
 * Rules:
 * - Each tag produces a distinct address (no collisions).
 * - All addresses are all-lowercase, so EIP-55 checksum verification is
 *   skipped by `normalizeAddress` and only the length check runs.
 * - This module is test-only and MUST NOT be imported by production code.
 */

/** Helper: pad a hex body to exactly 40 nibbles with trailing zeros. */
function pad40(hex: string): `0x${string}` {
  const padded = hex.padEnd(40, '0') as `0x${string}`;
  if (padded.length !== 40)
    throw new Error(`pad40: ${padded} is ${padded.length} chars, expected 40`);
  return `0x${padded}` as `0x${string}`;
}

// -- Inline-test addresses (redis-queue, queue, queue-reconcile, redis-queue-grace)

export const addrAAA = pad40('aaa');
export const addrBBB = pad40('bbb');
export const addrCCC = pad40('ccc');
export const addrDDD = pad40('ddd');

/** Stable 40-hex placeholder for "non-existent player" assertions. */
export const addrNone = pad40('0');
