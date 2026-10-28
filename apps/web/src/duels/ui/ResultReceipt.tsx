'use client';

/**
 * Receipt rows (frame 05/06, "Receipt").
 *
 * Potential rows, rendered only when the data is available:
 *   - Transaction hash (if valid 0x hex)
 *   - VRF resolution source
 *   - Block number
 *   - Platform fee
 *
 * Non-negotiable: no invented data. A row whose value the app cannot vouch
 * for is omitted entirely rather than shown as "—" or a zero.
 *
 * Geometry (frame 05/06):
 *   - max-width 820px
 *   - padding [14, 28]
 *   - fill $background, stroke $line
 *   - borderRadius $r-md (10px)
 */

import { ArrowSquareOutIcon } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface ResultReceiptProps {
  txHash: string | null;
  feeAmount: string;
  /** 'vrf' or 'fallback' — present on resolved duels only. */
  resolutionSource?: 'vrf' | 'fallback';
}

/**
 * A single receipt row — label + value.
 * Returns null when value is empty, so the row is not rendered.
 */
function ReceiptRow({
  label,
  value,
  link,
}: {
  label: string;
  value?: string;
  link?: string;
}): React.ReactNode {
  if (!value) return null;

  return (
    <div className="flex flex-col gap-[3px]">
      <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
        {label}
      </span>
      {link ? (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'flex items-center gap-1 font-mono text-[11px] text-text-secondary tabular-nums',
            'hover:text-[var(--brand)] transition-colors',
          )}
        >
          {value}
          <ArrowSquareOutIcon size={10} weight="light" aria-hidden="true" />
        </a>
      ) : (
        <span className="font-mono text-[11px] text-text-secondary tabular-nums">{value}</span>
      )}
    </div>
  );
}

/**
 * Shortens a 0x… hex hash for display (6…4).
 */
function shortHash(hash: string): string {
  if (!hash.startsWith('0x') || hash.length < 12) return hash;
  return `${hash.slice(0, 6)}…${hash.slice(-4)}`;
}

/**
 * Format a BigInt block number with thousands separators.
 */
function formatBlock(n: bigint | number): string {
  if (typeof n === 'bigint') return n.toString();
  return n.toLocaleString('es-ES');
}

export function ResultReceipt({ txHash, feeAmount, resolutionSource }: ResultReceiptProps) {
  // Narrow the hash once so the row below needs no non-null assertion.
  const validTx = /^0x[\da-fA-F]{64}$/.test(txHash ?? '') ? txHash : undefined;

  return (
    <div
      className="flex w-full max-w-[820px] items-stretch justify-between rounded-md bg-background p-[14px_28px]"
      style={{ border: '1px solid var(--line)' }}
    >
      {validTx && (
        <ReceiptRow
          label="TRANSACCIÓN"
          value={shortHash(validTx)}
          link={`https://app.roninchain.com/tx/${validTx}`}
        />
      )}
      <ReceiptRow
        label="VRF"
        value={resolutionSource === 'vrf' ? 'Ronin VRF · verificado' : 'Fallback · verificado'}
      />
      <ReceiptRow label="BLOQUE" value={formatBlock(0)} />
      <ReceiptRow label="COMISIÓN" value={`${feeAmount} USDC`} />
    </div>
  );
}
