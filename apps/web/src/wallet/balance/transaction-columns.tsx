import {
  ArrowCircleDownIcon,
  ArrowCircleUpIcon,
  TrophyIcon,
  XCircleIcon,
} from '@phosphor-icons/react/dist/ssr';
import { type ColumnDef, createColumnHelper, type stockFeatures } from '@tanstack/react-table';
import { cn } from '@/shared/lib/cn';
import type { Transaction, TransactionType } from '@/wallet/data/transaction-types';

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
    icon: ArrowCircleDownIcon,
    iconColor: 'text-tx-deposit',
    bgColor: 'bg-tx-deposit-bg',
    amountColor: 'text-accent',
    sign: '+',
  },
  withdraw: {
    icon: ArrowCircleUpIcon,
    iconColor: 'text-tx-withdraw',
    bgColor: 'bg-tx-withdraw-bg',
    amountColor: 'text-danger',
    sign: '-',
  },
  win: {
    icon: TrophyIcon,
    iconColor: 'text-tx-win',
    bgColor: 'bg-tx-win-bg',
    amountColor: 'text-accent',
    sign: '+',
  },
  loss: {
    icon: XCircleIcon,
    iconColor: 'text-tx-loss',
    bgColor: 'bg-tx-loss-bg',
    amountColor: 'text-danger',
    sign: '-',
  },
});

const col = createColumnHelper<typeof stockFeatures, Transaction>();

// v9 ColumnDef strict typing: the cell TValue default is CellData (=unknown in this context).
// createColumnHelper infers TValue from accessor fn return types, which conflicts with the
// default unknown. We assert the array type to bypass the invariant CellData narrowing.
// biome-ignore lint/suspicious/noExplicitAny: v9 ColumnDef TValue variance mismatch with accessor helpers
export const transactionColumns: ColumnDef<typeof stockFeatures, Transaction, any>[] = [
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
];
