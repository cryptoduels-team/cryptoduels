/**
 * HeroReceipt — static illustration of an on-chain receipt card for the landing hero.
 *
 * Mock values (hashes, block number) look like design mockups and must never be
 * wired to live values.
 */

import { ArrowSquareOutIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';

function ReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-5">
      <span className="text-[10px] font-normal uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <span className="text-[9.5px] font-normal tabular-nums text-text-secondary">{value}</span>
    </div>
  );
}

/**
 * Hero receipt card — the dark illustration card showing on-chain verification
 * details beneath the HeroTicket.
 */
export function HeroReceipt() {
  return (
    <div
      className="flex w-full flex-col gap-2.5 rounded-lg border border-black/20 bg-ink-950 px-5 py-4"
      aria-hidden="true"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-[8.5px] font-normal uppercase tracking-wider text-text-muted">
          RECIBO ON-CHAIN
        </span>
        <Link
          href="https://app.roninchain.com"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-[9px] font-normal text-text-secondary underline-offset-2 hover:underline"
        >
          Ver en el explorador ↗
          <ArrowSquareOutIcon size={10} weight="thin" aria-hidden="true" />
        </Link>
      </div>

      {/* Rows */}
      <ReceiptRow label="Transacción" value="0x7f3a…a91c" />
      <ReceiptRow label="Semilla VRF" value="0x91af…02bd" />
      <ReceiptRow label="Bloque" value="42.118.910" />
    </div>
  );
}
