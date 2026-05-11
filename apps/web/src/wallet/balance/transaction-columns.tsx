import {
  ArrowCircleDown,
  ArrowCircleUp,
  ArrowSquareOut,
  Trophy,
  XCircle,
} from '@phosphor-icons/react/dist/ssr';
import { createColumnHelper } from '@tanstack/react-table';
import { cn } from '@/shared/lib/cn';
import type { Transaction, TransactionType } from '@/wallet/data/transaction-types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

const typeConfig: Readonly<
  Record<
    TransactionType,
    {
      icon: React.ElementType;
      iconColor: string;
      bgColor: string;
      amountColor: string;
      sign: '+' | '-';
    }
  >
> = Object.freeze({
  deposit: {
    icon: ArrowCircleDown,
    iconColor: 'text-tx-deposit',
    bgColor: 'bg-tx-deposit-bg',
    amountColor: 'text-accent',
    sign: '+',
  },
  withdraw: {
    icon: ArrowCircleUp,
    iconColor: 'text-tx-withdraw',
    bgColor: 'bg-tx-withdraw-bg',
    amountColor: 'text-danger',
    sign: '-',
  },
  win: {
    icon: Trophy,
    iconColor: 'text-tx-win',
    bgColor: 'bg-tx-win-bg',
    amountColor: 'text-accent',
    sign: '+',
  },
  loss: {
    icon: XCircle,
    iconColor: 'text-tx-loss',
    bgColor: 'bg-tx-loss-bg',
    amountColor: 'text-danger',
    sign: '-',
  },
});

const col = createColumnHelper<Transaction>();

export const transactionColumns = [
  col.display({
    id: 'type',
    header: 'Tipo',
    cell: ({ row }) => {
      const config = typeConfig[row.original.type];
      const Icon = config.icon;
      return (
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
            config.bgColor,
          )}
          aria-hidden="true"
        >
          <Icon size={18} weight="light" className={config.iconColor} />
        </span>
      );
    },
  }),

  col.accessor('description', {
    id: 'description',
    header: 'Descripción',
    cell: ({ row }) => (
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-body text-[14px] font-medium text-foreground/90">
          {row.original.description}
        </span>
        <span className="font-body text-[12px] text-text-dimmed">{row.original.relativeTime}</span>
      </div>
    ),
  }),

  col.accessor('amount', {
    id: 'amount',
    header: 'Importe',
    cell: ({ row }) => {
      const config = typeConfig[row.original.type];
      return (
        <div className="flex flex-col items-end gap-0.5">
          <span className={cn('font-mono text-[14px] font-semibold', config.amountColor)}>
            {config.sign}
            {row.original.amount} USDC
          </span>
          {row.original.status === 'pending' ? (
            <span className="rounded-full bg-warning/10 px-2 py-0.5 font-body text-[10px] font-semibold uppercase tracking-wide text-warning">
              Pendiente
            </span>
          ) : (
            <span className="size-2 rounded-full bg-accent" role="img" aria-label="Confirmado" />
          )}
        </div>
      );
    },
  }),

  col.display({
    id: 'tx',
    header: '',
    cell: ({ row }) => {
      const { txHash, description, relativeTime } = row.original;
      const isValidTxHash = /^0x[\da-fA-F]{64}$/.test(txHash ?? '');
      if (!isValidTxHash) return null;
      const explorerUrl = `${RONIN_EXPLORER_BASE}/${txHash}`;
      return (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'flex h-full w-full items-center justify-center',
            'text-text-dimmed transition-colors hover:text-text-secondary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:rounded-sm',
          )}
          aria-label={`Ver transacción en explorador — ${description} ${relativeTime}`}
        >
          <ArrowSquareOut size={16} weight="light" aria-hidden="true" />
        </a>
      );
    },
  }),
];
