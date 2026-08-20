/**
 * USDC formatting and parsing helpers.
 *
 * Rules (from money-decimal-handling skill):
 * - USDC has 6 decimals — never assume 18 (that's ETH)
 * - Always use parseUnits/formatUnits for human↔raw conversion
 * - formatUSDC: Intl.NumberFormat('es-ES') + manual ' USDC' suffix
 * - parseUSDC: cast string as `${number}` after validation
 * - NEVER use Number() or parseFloat() directly on BigInt amounts
 */

import { formatUnits, parseUnits } from 'viem';

/**
 * Format a raw USDC amount (6 decimals) to human-readable Spanish locale.
 *
 * Examples:
 *   formatUSDC(10_000_000n) → "10,00 USDC"
 *   formatUSDC(500_000n)    → "0,50 USDC"
 *   formatUSDC(1_000_000_000_000n) → "1.000.000,00 USDC"
 *
 * Note: USDC is NOT ISO 4217 — never use style: 'currency' (RangeError).
 * Instantiate formatter once outside hot paths (Intl formatters are expensive to create).
 */
const usdcFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUSDC(rawAmount: bigint): string {
  return usdcFormatter.format(parseFloat(formatUnits(rawAmount, 6))) + ' USDC';
}

/**
 * Parse a human USDC string to raw bigint (6 decimals).
 *
 * Examples:
 *   parseUSDC("10")      → 10_000_000n
 *   parseUSDC("0.5")     → 500_000n
 *   parseUSDC("10.50")   → 10_500_000n
 *
 * The cast `as \`${number}\`` is safe because viem will throw
 * InvalidDecimalNumberError at runtime if the string is malformed.
 * Callers should validate format before calling (e.g., Zod regex).
 */
export function parseUSDC(value: string): bigint {
  return parseUnits(value as `${number}`, 6);
}
