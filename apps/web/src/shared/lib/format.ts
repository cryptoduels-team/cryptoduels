/**
 * Format USDC amount from raw bigint (6 decimals) to display string.
 * Shows 2 decimal places by default for clean UI. Use formatUSDCFull
 * for full 6-decimal precision when needed (e.g., fee breakdowns).
 *
 * NOTE: Truncates, does NOT round. 1_005_000n → "1.00" not "1.01".
 * This is intentional — rounding USDC display amounts could show more
 * than the user actually has. Truncation is conservative and safe.
 */
export function formatUSDC(amount: bigint, decimals: 2 | 6 = 2): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const str = abs.toString().padStart(7, '0');
  const whole = str.slice(0, -6) || '0';
  const decimal = str.slice(-6).slice(0, decimals);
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

// ---------------------------------------------------------------------------
// Intl-based formatters — locale es-ES (norma RAE)
// ---------------------------------------------------------------------------

const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const relativeFormatter = new Intl.RelativeTimeFormat('es', {
  numeric: 'auto',
});

/**
 * Format a BigInt USDC amount (6 decimals) with es-ES locale separators.
 * Uses string-safe BigInt math — never converts to floating point.
 * Returns "1.234,56" format.
 */
export function formatUSDCIntl(amount: bigint): string {
  const raw = formatUSDC(amount, 6);
  const [whole, frac] = raw.split('.');
  const withThousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const trimmed = frac.replace(/0+$/, '') || '00';
  const padded = trimmed.length < 2 ? trimmed.padEnd(2, '0') : trimmed;
  return `${withThousands},${padded}`;
}

/** Format a BigInt USDC amount with prefix. Returns "USDC 1.234,56". */
export function formatUSDCWithPrefix(amount: bigint): string {
  return `USDC ${formatUSDCIntl(amount)}`;
}

/** Format a date as "26 mar 2026, 16:30" (es-ES medium/short). */
export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}

/** Format relative time: "hace 3 minutos", "ayer", "hace 2 horas". */
export function timeAgo(date: Date): string {
  const diffMs = date.getTime() - Date.now();
  const diffSec = Math.round(diffMs / 1000);
  const diffMin = Math.round(diffSec / 60);
  const diffHr = Math.round(diffMin / 60);
  const diffDay = Math.round(diffHr / 24);

  if (Math.abs(diffSec) < 60) return relativeFormatter.format(diffSec, 'second');
  if (Math.abs(diffMin) < 60) return relativeFormatter.format(diffMin, 'minute');
  if (Math.abs(diffHr) < 24) return relativeFormatter.format(diffHr, 'hour');
  return relativeFormatter.format(diffDay, 'day');
}
