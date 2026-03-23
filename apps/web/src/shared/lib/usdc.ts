/** Compare two USDC string amounts. Returns -1, 0, or 1. Mock-safe, no parseFloat required. */
export function compareUSDC(a: string, b: string): number {
  const normalize = (s: string) => {
    const [whole = '0', frac = ''] = s.split('.');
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
  const [whole = '0', frac = ''] = amount.split('.');
  return `${whole}.${frac.padEnd(2, '0').slice(0, 2)}`;
}
