'use client';

import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { AnimatePresence, m } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';
import type { Transaction, TransactionType } from '@/wallet/data/transaction-types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

const TABS = ['Todo', 'Duelos', 'Depósitos', 'Retiros'] as const;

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

/**
 * Transaction list — matches Frame 07 row anatomy:
 * icon · title · subtitle → amount (+/- with color) · date · hash with link
 */
export function TransactionList({ transactions, className }: TransactionListProps) {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>(TABS[0]);

  // Tab → transaction-type filter. Duel rows are wins and losses; deposits
  // and withdrawals map to their own types.
  const TAB_TYPES: Record<(typeof TABS)[number], readonly TransactionType[] | null> = {
    Todo: null,
    Duelos: ['win', 'loss'],
    Depósitos: ['deposit'],
    Retiros: ['withdraw'],
  };
  const activeTypes = TAB_TYPES[activeTab];
  const visible = activeTypes
    ? transactions.filter((tx) => activeTypes.includes(tx.type))
    : transactions;

  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="font-display text-[17px] font-semibold text-foreground">Movimientos</span>
        <div className="flex gap-1 rounded-lg bg-background p-0.5">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={cn(
                'rounded-md px-3 py-1.5 font-body text-[12px] font-medium transition-colors',
                activeTab === tab
                  ? 'bg-background-surface text-foreground'
                  : 'text-text-muted hover:text-foreground',
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* List — AnimatePresence fades empty↔rows on swap (opacity only). */}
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
              {visible.map((tx, index) => {
                const isValidTxHash = /^0x[\da-fA-F]{64}$/.test(tx.txHash ?? '');
                const explorerUrl = isValidTxHash
                  ? `${RONIN_EXPLORER_BASE}/${tx.txHash}`
                  : undefined;
                // Heuristic: deposits and wins are positive; withdrawals and losses are negative.
                const isPositive = tx.type === 'deposit' || tx.type === 'win';
                const amountColor = isPositive ? 'text-win' : 'text-loss';
                const sign = isPositive ? '+' : '-';

                const rowContent = (
                  <>
                    {/* Type icon cell */}
                    <span
                      className={cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-full',
                        tx.type === 'deposit' && 'bg-tx-deposit-bg',
                        tx.type === 'withdraw' && 'bg-tx-withdraw-bg',
                        tx.type === 'win' && 'bg-tx-win-bg',
                        tx.type === 'loss' && 'bg-tx-loss-bg',
                      )}
                      aria-hidden="true"
                    >
                      {tx.type === 'deposit' && (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          className="text-tx-deposit"
                        >
                          <path
                            fill="currentColor"
                            d="M12 2a1 1 0 0 1 1 1v10.586l2.293-2.293a1 1 0 1 1 1.414 1.414l-4 4a1 1 0 0 1-1.414 0l-4-4a1 1 0 1 1 1.414-1.414L11 13.586V3a1 1 0 0 1 1-1Z"
                          />
                        </svg>
                      )}
                      {tx.type === 'withdraw' && (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          className="text-tx-withdraw"
                        >
                          <path
                            fill="currentColor"
                            d="M12 22a1 1 0 0 1-1-1v-10.586l-2.293 2.293a1 1 0 1 1-1.414-1.414l4-4a1 1 0 0 1 1.414 0l4 4a1 1 0 1 1-1.414 1.414L13 10.414V21a1 1 0 0 1-1 1Z"
                          />
                        </svg>
                      )}
                      {tx.type === 'win' && (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          className="text-tx-win"
                        >
                          <path
                            fill="currentColor"
                            d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01Z"
                          />
                        </svg>
                      )}
                      {tx.type === 'loss' && (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          aria-hidden="true"
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          className="text-tx-loss"
                        >
                          <path
                            fill="currentColor"
                            d="M7.757 12.5L3.293 17.96l1.746 1.746L9.5 14.24l4.46 4.464 1.746-1.746L11.243 12.5l4.464-4.46-1.746-1.746L9.5 10.757 5.036 6.293 3.293 8.04Z"
                          />
                        </svg>
                      )}
                    </span>

                    {/* Description cell */}
                    <div className="min-w-0 flex-1">
                      <span className="block truncate font-body text-[14px] font-medium text-foreground/90">
                        {tx.description}
                      </span>
                      {/* Sub-line: game type + tier (when available) */}
                      {tx.gameType ? (
                        <span className="truncate font-body text-[12px] text-text-dimmed">
                          {tx.gameType}
                          {tx.tier ? ` · ${tx.tier}` : null}
                        </span>
                      ) : (
                        <span className="font-body text-[12px] text-text-dimmed">
                          {tx.relativeTime}
                        </span>
                      )}
                    </div>

                    {/* Amount with sign and color */}
                    <span
                      className={cn('font-mono text-[14px] font-semibold shrink-0', amountColor)}
                    >
                      {sign}
                      {tx.amount} USDC
                    </span>

                    {/* Status indicator — pending badge or confirmed dot */}
                    {tx.status === 'pending' ? (
                      <span className="rounded-full bg-warning/10 px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-wide text-warning shrink-0">
                        Pendiente
                      </span>
                    ) : (
                      <span
                        className="size-2 rounded-full bg-accent"
                        role="img"
                        aria-label="Confirmado"
                      />
                    )}

                    {/* Date/time */}
                    {tx.gameType ? (
                      <span className="font-body text-[12px] text-text-dimmed shrink-0">
                        {tx.relativeTime}
                      </span>
                    ) : null}

                    {/* Hash with explorer link */}
                    {explorerUrl ? (
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[12px] text-link hover:underline shrink-0"
                      >
                        {tx.txHash?.slice(0, 6)}…
                        <ArrowRightIcon size={12} weight="light" className="inline ml-0.5" />
                      </a>
                    ) : (
                      <span
                        className="font-mono text-[12px] text-text-dimmed shrink-0"
                        aria-hidden="true"
                      >
                        {tx.txHash?.slice(0, 6)}…
                      </span>
                    )}
                  </>
                );

                return (
                  <li key={tx.id} className="list-none">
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
                        aria-label={`${tx.description} — ${tx.amount} USDC, ${tx.relativeTime}`}
                      >
                        {rowContent}
                      </a>
                    ) : (
                      // Semantic-neutral on purpose: an invalid hash must not
                      // render as a link (TL.7 pins the DIV branch).
                      // biome-ignore lint/a11y/useSemanticElements: the row is a link only when the tx hash is valid; TL.7 pins the neutral DIV for invalid hashes.
                      <div
                        role="group"
                        className="flex w-full items-center gap-3 px-5 py-4"
                        aria-label={`${tx.description} — ${tx.amount} USDC, ${tx.relativeTime}`}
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
