/**
 * Format USDC amount from raw bigint (6 decimals) to display string.
 * Shows 2 decimal places by default for clean UI. Use formatUSDCFull
 * for full 6-decimal precision when needed (e.g., fee breakdowns).
 */
export function formatUSDC(amount: bigint, decimals: 2 | 6 = 2): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const str = abs.toString().padStart(7, '0');
  const whole = str.slice(0, -6) || '0';
  const decimal = str.slice(-6, -6 + decimals);
  return `${negative ? '-' : ''}${whole}.${decimal}`;
}

/** Format with full 6-decimal USDC precision */
export function formatUSDCFull(amount: bigint): string {
  return formatUSDC(amount, 6);
}

/** Format a wallet address to truncated form */
export function truncateAddress(address: string): string {
  if (address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
