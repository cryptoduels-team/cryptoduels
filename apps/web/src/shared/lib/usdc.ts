/**
 * Sanitize a USDC string to a safe numeric form before BigInt conversion.
 * Strips any characters that are not digits or a single decimal point.
 * Falls back to '0' and logs if the input is not a valid numeric string.
 */
function sanitizeUSDCString(s: string): string {
  // @security USDC amounts are always non-negative decimals (uint256 on-chain).
  // Reject anything else outright instead of stripping disallowed characters:
  // the previous strip approach silently flipped "-1.00" → "1.00" (sign loss)
  // and mangled "1e6" → "16" (engram #1761). Accepts "123", "1.5", ".5", "1."
  // (typing-friendly); rejects signs, scientific notation, and embedded letters.
  const trimmed = s.trim();
  if (!/^\d+(\.\d+)?$|^\.\d+$|^\d+\.$/.test(trimmed)) {
    console.error('[usdc] Invalid USDC string, falling back to 0:', s);
    return '0';
  }
  return trimmed;
}

/** Compare two USDC string amounts. Returns -1, 0, or 1. Mock-safe, no parseFloat required. */
export function compareUSDC(a: string, b: string): number {
  const normalize = (s: string) => {
    const safe = sanitizeUSDCString(s);
    const [whole = '0', frac = ''] = safe.split('.');
    return BigInt(whole + frac.padEnd(6, '0').slice(0, 6));
  };
  const aN = normalize(a);
  const bN = normalize(b);
  return aN < bN ? -1 : aN > bN ? 1 : 0;
}

/** Check if USDC amount string is positive (> 0). */
export function isPositiveUSDC(amount: string): boolean {
  return compareUSDC(amount, '0') > 0;
}

/** Format a USDC string to 2 decimal places for display. */
export function formatUSDCDisplay(amount: string): string {
  const safe = sanitizeUSDCString(amount);
  const [whole = '0', frac = ''] = safe.split('.');
  // `whole` can be an empty string for a leading-dot input like ".5" (the
  // default only applies to `undefined`, not ''), which would render ".50".
  return `${whole || '0'}.${frac.padEnd(2, '0').slice(0, 2)}`;
}
