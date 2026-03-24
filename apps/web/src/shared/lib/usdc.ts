/**
 * Sanitize a USDC string to a safe numeric form before BigInt conversion.
 * Strips any characters that are not digits or a single decimal point.
 * Falls back to '0' and logs if the input is not a valid numeric string.
 */
function sanitizeUSDCString(s: string): string {
  // Allow digits and at most one decimal point
  const cleaned = s.replace(/[^\d.]/g, '');
  // Reject if more than one decimal point or the result is empty
  if ((cleaned.match(/\./g)?.length ?? 0) > 1 || cleaned === '' || cleaned === '.') {
    console.error('[usdc] Invalid USDC string, falling back to 0:', s);
    return '0';
  }
  return cleaned || '0';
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
  return `${whole}.${frac.padEnd(2, '0').slice(0, 2)}`;
}
