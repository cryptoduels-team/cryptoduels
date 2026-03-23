import {
  ArrowCircleDown,
  ArrowCircleUp,
  Trophy,
  XCircle,
} from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';
import type { Transaction } from '@/wallet/data/mock-transactions';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

const typeConfig = {
  deposit: {
    icon: ArrowCircleDown,
    iconColor: 'text-tx-deposit',
    bgColor: 'bg-[var(--tx-deposit-bg)]',
    amountColor: 'text-accent',
    sign: '+',
  },
  withdraw: {
    icon: ArrowCircleUp,
    iconColor: 'text-tx-withdraw',
    bgColor: 'bg-[var(--tx-withdraw-bg)]',
    amountColor: 'text-danger',
    sign: '-',
  },
  win: {
    icon: Trophy,
    iconColor: 'text-tx-win',
    bgColor: 'bg-[var(--tx-win-bg)]',
    amountColor: 'text-accent',
    sign: '+',
  },
  loss: {
    icon: XCircle,
    iconColor: 'text-tx-loss',
    bgColor: 'bg-[var(--tx-loss-bg)]',
    amountColor: 'text-danger',
    sign: '-',
  },
};

interface TransactionRowProps {
  tx: Transaction;
}

export function TransactionRow({ tx }: TransactionRowProps) {
  const config = typeConfig[tx.type];
  const Icon = config.icon;
  const explorerUrl = `${RONIN_EXPLORER_BASE}/${tx.txHash}`;

  return (
    <a
      href={explorerUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'flex w-full items-center gap-3 px-5 py-4',
        'transition-colors hover:bg-foreground/[0.02]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
      )}
      aria-label={`${tx.description} — ${config.sign}${tx.amount} USDC, ${tx.relativeTime}`}
    >
      {/* Icon */}
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
          config.bgColor,
        )}
        aria-hidden="true"
      >
        <Icon size={18} weight="light" className={config.iconColor} />
      </span>

      {/* Description */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-body text-[14px] font-medium text-foreground/90 truncate">
          {tx.description}
        </span>
        <span className="font-body text-[12px] text-text-dimmed">
          {tx.relativeTime}
        </span>
      </div>

      {/* Amount + status */}
      <div className="flex flex-col items-end gap-0.5">
        <span className={cn('font-mono text-[14px] font-semibold', config.amountColor)}>
          {config.sign}{tx.amount} USDC
        </span>
        {tx.status === 'pending' ? (
          <span className="rounded-full bg-warning/10 px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-wide text-warning">
            Pendiente
          </span>
        ) : (
          <span className="h-2 w-2 rounded-full bg-accent" role="img" aria-label="Confirmado" />
        )}
      </div>
    </a>
  );
}
