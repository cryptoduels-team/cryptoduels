import Link from 'next/link';
import { ArrowRight } from '@phosphor-icons/react/dist/ssr';
import { TransactionRow } from '@/wallet/balance/TransactionRow';
import { cn } from '@/shared/lib/cn';
import type { Transaction } from '@/wallet/data/mock-transactions';

interface TransactionListProps {
  transactions: Transaction[];
  className?: string;
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12">
      <span className="font-body text-[14px] text-text-muted">
        Sin transacciones aún
      </span>
      <span className="font-body text-[12px] text-text-dimmed">
        Tu historial aparecerá aquí
      </span>
    </div>
  );
}

export function TransactionList({ transactions, className }: TransactionListProps) {
  return (
    <div className={cn('flex flex-col gap-5', className)}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <span className="font-body text-[11px] font-semibold uppercase tracking-[0.1em] text-text-muted">
            Actividad Reciente
          </span>
          <h2 className="font-display text-[26px] font-bold tracking-[-0.3px] text-foreground">
            Transacciones
          </h2>
        </div>
      </div>

      {/* List card */}
      <div
        className="overflow-hidden rounded-[16px] border border-border-subtle bg-background-sunken"
        role="list"
        aria-label="Transacciones recientes"
      >
        {transactions.length === 0 ? (
          <EmptyState />
        ) : (
          transactions.map((tx, index) => (
            <div key={tx.id} role="listitem">
              {index > 0 && (
                <div className="mx-5 h-px bg-border-subtle/40" aria-hidden="true" />
              )}
              <TransactionRow tx={tx} />
            </div>
          ))
        )}
      </div>

      {/* View all link */}
      {transactions.length > 0 && (
        <Link
          href="/historial"
          className={cn(
            'flex items-center gap-1.5 self-start',
            'font-body text-[13px] font-medium text-text-muted',
            'transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            'focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
        >
          Ver todo el historial
          <ArrowRight size={14} weight="light" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
