'use client';

import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { flexRender, stockFeatures, useTable } from '@tanstack/react-table';
import { AnimatePresence, m } from 'motion/react';
import Link from 'next/link';
import { cn } from '@/shared/lib/cn';
import { transactionColumns } from '@/wallet/balance/transaction-columns';
import type { Transaction } from '@/wallet/data/transaction-types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

// Subtle fade applied only to opacity — no transform, no bounce. Data tables
// are information-dense UI; 150 ms ease-out is the minimum perceivable cue
// that the content changed without being distracting.
const FADE = { duration: 0.15, ease: 'easeOut' } as const;

interface TransactionListProps {
  transactions: Transaction[];
  className?: string;
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12">
      <span className="font-body text-[14px] text-text-muted">Sin transacciones aún</span>
      <span className="font-body text-[12px] text-text-dimmed">Tu historial aparecerá aquí</span>
    </div>
  );
}

export function TransactionList({ transactions, className }: TransactionListProps) {
  const table = useTable<typeof stockFeatures, Transaction>({
    features: stockFeatures,
    data: transactions,
    columns: transactionColumns,
  });

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-[17px] font-semibold text-foreground">Movimientos</span>
        <div className="flex gap-1 rounded-md bg-background p-0.5">
          <button
            type="button"
            className="rounded-sm bg-background-surface px-3 py-1.5 font-body text-[12px] font-medium text-foreground transition-colors"
          >
            Todos
          </button>
          <button
            type="button"
            className="rounded-sm px-3 py-1.5 font-body text-[12px] font-medium text-text-muted transition-colors hover:text-foreground"
          >
            Depósitos
          </button>
        </div>
      </div>

      {/* List card — AnimatePresence fades empty↔rows on swap (opacity only). */}
      <AnimatePresence mode="wait" initial={false}>
        {transactions.length === 0 ? (
          <m.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE}
          >
            <EmptyState />
          </m.div>
        ) : (
          <m.div
            key="list"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE}
          >
            {/* aria-live="polite": screen readers announce when new transactions
                load or the list updates while the user is on the page. */}
            <ul
              className="overflow-hidden rounded-2xl border border-border-subtle bg-background-sunken list-none m-0 p-0"
              aria-label="Transacciones recientes"
              aria-live="polite"
            >
              {table.getRowModel().rows.map((row, index) => {
                const tx = row.original;
                const isValidTxHash = /^0x[\da-fA-F]{64}$/.test(tx.txHash ?? '');
                const explorerUrl = isValidTxHash
                  ? `${RONIN_EXPLORER_BASE}/${tx.txHash}`
                  : undefined;
                const cells = row.getVisibleCells();
                const rowContent = (
                  <>
                    {/* Type icon cell */}
                    {flexRender(cells[0].column.columnDef.cell, cells[0].getContext())}

                    {/* Description cell (flex-1) */}
                    <div className="min-w-0 flex-1">
                      {flexRender(cells[1].column.columnDef.cell, cells[1].getContext())}
                    </div>

                    {/* Amount + status cell */}
                    {flexRender(cells[2].column.columnDef.cell, cells[2].getContext())}
                  </>
                );

                // Sync the aria-label between <a> and <div> paths via a single
                // expression so renames in one don't drift from the other (DRY
                // between render branches).
                const rowAriaLabel = `${tx.description} — ${tx.amount} USDC, ${tx.relativeTime}`;
                return (
                  <li key={row.id} className="list-none">
                    {index > 0 && (
                      <div className="mx-5 h-px bg-border-subtle/40" aria-hidden="true" />
                    )}
                    {explorerUrl ? (
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          'flex w-full items-center gap-3 px-5 py-4',
                          'transition-colors hover:bg-foreground/[0.02]',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                        )}
                        aria-label={rowAriaLabel}
                      >
                        {rowContent}
                      </a>
                    ) : (
                      // HTML5: <section> requires a thematic heading; a tx row is
                      // neither thematic nor standalone, just a row inside <ul>/<li>.
                      // <div role="group"> exposes the aria-label to assistive tech;
                      // a plain <div> is a generic container whose accessible name is
                      // ignored by browsers. The <li> parent already provides list
                      // semantics, so role="group" adds labelling without duplication.
                      // biome-ignore lint/a11y/useSemanticElements: a <fieldset> per <li> is form semantics with no form; `role="group"` only exposes the aria-label (see rationale above, TL.7 asserts the DIV tag)
                      <div
                        role="group"
                        className="flex w-full items-center gap-3 px-5 py-4"
                        aria-label={rowAriaLabel}
                      >
                        {rowContent}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </m.div>
        )}
      </AnimatePresence>

      {/* View all link */}
      {transactions.length > 0 && (
        <Link
          href="/history"
          className={cn(
            'flex items-center gap-1.5 self-start',
            'font-body text-[13px] font-medium text-text-muted',
            'transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            'focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
        >
          Ver todo el historial
          <ArrowRightIcon size={14} weight="light" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
