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
 *
 * `total` is a plain `bigint`, not a generic. A generic `<T extends bigint>`
 * inferred `T` from the argument, so `splitSchema(100n, 3, z.bigint())` demanded
 * a validator of the literal type `100n` — which no real value satisfies — and
 * the validator silently became a no-op. For a fee-distribution guard that is
 * the wrong failure mode.
 */
export const splitSchema = (total: bigint, parts: number, partValidator: z.ZodType<bigint>) => {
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
 * Exact by construction for any amount USDC can hold: `Intl.NumberFormat`
 * formats the BigInt integer part and the 6-digit fraction is appended as a
 * string, so the cent digits never pass through a float. The integer part does:
 * `Intl.NumberFormat.prototype.format` converts a BigInt to a Number internally,
 * which would round past Number.MAX_SAFE_INTEGER. USDC's whole part tops out
 * around 10^7 (unit base 10^6), orders of magnitude below that, so it cannot be
 * reached here — but the earlier version of this comment claimed precision was
 * never lost at all, which was not true and would have been believed.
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
