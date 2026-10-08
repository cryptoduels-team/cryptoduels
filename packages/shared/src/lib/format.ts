/**
 * Monetary formatting utilities.
 *
 * USDC uses 6 decimals. All monetary values are BigInt internally.
 *
 * @see money-decimal-handling SKILL.md
 */

import { z } from 'zod';

// ── Remainder-last splitter ────────────────────────────────────────────

/**
 * Split a BigInt total into n equal parts with the remainder assigned
 * to the LAST part. Guarantees: sum(parts) === total.
 *
 * @param total — amount to split (must be > 0).
 * @param parts — number of parts to split into (must be > 0).
 * @returns Array of n bigints that sum to `total`.
 * @throws Error if total < 0 or parts <= 0.
 *
 * @example
 * splitEvenly(100n, 3) // [33n, 33n, 34n]  (remainder on last)
 * splitEvenly(100n, 5) // [20n, 20n, 20n, 20n, 20n] (exact division)
 * splitEvenly(100n, 1) // [100n]
 */
export function splitEvenly(total: bigint, parts: number): bigint[] {
  if (parts <= 0) {
    throw new Error(`splitEvenly: parts must be > 0, got ${parts}`);
  }
  if (total < 0n) {
    throw new Error(`splitEvenly: total must be >= 0, got ${total}`);
  }

  const base = total / BigInt(parts);
  const remainder = total % BigInt(parts);

  const result: bigint[] = new Array(parts).fill(base);
  if (remainder > 0n) {
    result[parts - 1] += remainder; // remainder on last part
  }

  // Invariant: sum(result) === total
  return result;
}

/**
 * Zod 4 schema for validating that a value looks like a split result —
 * all parts are non-negative bigints, and they sum to a specific total.
 *
 * Useful for validating externally-provided splits (e.g. fee distribution).
 */
export const splitSchema = <T extends bigint>(
  total: T,
  parts: number,
  partValidator: z.ZodType<T>,
) => {
  return z
    .array(partValidator)
    .length(parts)
    .refine(
      (arr) => {
        let sum = 0n;
        for (const v of arr) {
          sum += v;
        }
        return sum === total;
      },
      {
        message: `parts must sum to total (${total})`,
      },
    );
};

// ── Number formatting ──────────────────────────────────────────────────

/**
 * Format a USDC amount (BigInt with 6 decimals) to a human-readable string.
 *
 * @param amount — BigInt in smallest unit (e.g. 1_000_000n = 1.000000 USDC).
 * @returns Formatted string with commas and 6 decimals.
 *
 * @example
 * formatUsdc(1_000_000n)    // "1.000000"
 * formatUsdc(12_345_678n)   // "12.345678"
 * formatUsdc(0n)            // "0.000000"
 */
export function formatUsdc(amount: bigint): string {
  if (amount === 0n) return '0.000000';

  const negative = amount < 0n;
  const abs = negative ? -amount : amount;

  const whole = abs / 1_000_000n;
  const fractional = abs % 1_000_000n;

  const fracStr = fractional.toString().padStart(6, '0');

  return `${negative ? '-' : ''}${whole}.${fracStr}`;
}

const usdcWholeFormatter = new Intl.NumberFormat('es-ES', { useGrouping: true });

/**
 * Format a USDC amount for display in a localized context (es-ES).
 *
 * Exact by construction: `Intl.NumberFormat` formats the BigInt integer part
 * (never a float) and the 6-digit fraction is appended as a string, so no
 * precision is ever lost — a `parseFloat` on the raw amount rounds values past
 * Number.MAX_SAFE_INTEGER and is rejected by money-decimal-handling.
 *
 * @param amount — BigInt in smallest unit (6 decimals).
 * @returns Localized string with 'USDC' suffix, e.g. "1.234,567890 USDC".
 */
export function formatUsdcLocale(amount: bigint): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, '0');
  return `${negative ? '-' : ''}${usdcWholeFormatter.format(whole)},${frac} USDC`;
}
