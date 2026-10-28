import { ArrowCircleDownIcon, ArrowCircleUpIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { cn } from '@/shared/lib/cn';
import { DoubleBezelCard } from '@/shared/ui/DoubleBezelCard';

interface BalanceCardProps {
  balance: string;
  className?: string;
}

export function BalanceCard({ balance, className }: BalanceCardProps) {
  return (
    <DoubleBezelCard outerClassName={cn('rounded-2xl', className)}>
      <div className="flex flex-col gap-5 px-2 py-1">
        <div className="flex flex-col gap-1">
          <span className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
            Saldo total
          </span>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[56px] font-bold leading-none tracking-[-0.06em] text-foreground">
              {balance}
            </span>
            <span className="font-mono text-[20px] font-semibold text-usdc">USDC</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-body text-[11px] font-medium uppercase tracking-[0.1em] text-win">
              Verificado on-chain
            </span>
          </div>
          <span className="font-body text-[13px] text-text-dimmed">≈ ${balance} USD</span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/wallet/deposit"
            className={cn(
              'flex flex-1 items-center justify-center gap-2.5',
              'rounded-full bg-accent py-3.5 px-7',
              'font-display text-[15px] font-semibold text-accent-foreground',
              'transition-colors hover:bg-accent-hover focus-visible:outline-none',
              'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
              'focus-visible:ring-offset-background-surface',
            )}
            aria-label="Ir a depositar USDC"
          >
            <span className="flex size-7 items-center justify-center rounded-full bg-white/20">
              <ArrowCircleDownIcon size={16} weight="fill" className="text-white" />
            </span>
            Depositar
          </Link>

          <Link
            href="/wallet/withdraw"
            className={cn(
              'flex flex-1 items-center justify-center gap-2.5',
              'rounded-full border border-border-bright bg-transparent py-3.5 px-7',
              'font-display text-[15px] font-semibold text-text-secondary',
              'transition-colors hover:border-border-bright/80 hover:text-foreground',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              'focus-visible:ring-offset-2 focus-visible:ring-offset-background-surface',
            )}
            aria-label="Ir a retirar USDC"
          >
            <span className="flex size-7 items-center justify-center rounded-full bg-white/5">
              <ArrowCircleUpIcon size={16} weight="light" className="text-text-secondary" />
            </span>
            Retirar
          </Link>
        </div>
      </div>
    </DoubleBezelCard>
  );
}
