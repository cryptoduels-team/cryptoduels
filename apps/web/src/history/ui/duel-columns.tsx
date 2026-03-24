import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { Coin, DiceFive, TrendUp, ArrowSquareOut, Question } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';
import type { DuelRecord, GameId } from '@/history/data/types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

const GAME_ICON_MAP: Record<GameId, React.ElementType> = {
  'coin-flip': Coin,
  'dice-roll': DiceFive,
  'higher-lower': TrendUp,
};

const GAME_ICON_COLOR: Record<GameId, string> = {
  'coin-flip': 'text-game-coin-flip',
  'dice-roll': 'text-game-dice-roll',
  'higher-lower': 'text-game-higher-lower',
};

const col = createColumnHelper<DuelRecord>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const duelColumns: ColumnDef<DuelRecord, any>[] = [
  col.display({
    id: 'game',
    header: 'Juego',
    cell: ({ row }) => {
      const { gameId, gameName } = row.original;
      const GameIcon = GAME_ICON_MAP[gameId];
      const iconColor = GAME_ICON_COLOR[gameId];
      if (!GameIcon) {
        console.warn('[duel-columns] Unknown gameId, rendering fallback icon:', gameId);
        return (
          <div className="flex items-center gap-2">
            <Question size={16} weight="light" className="text-text-dimmed" aria-hidden="true" />
            <span className="font-body text-[13px] font-medium text-foreground/90">{gameName}</span>
          </div>
        );
      }
      return (
        <div className="flex items-center gap-2">
          <GameIcon size={16} weight="light" className={iconColor} aria-hidden="true" />
          <span className="font-body text-[13px] font-medium text-foreground/90">{gameName}</span>
        </div>
      );
    },
  }),

  col.accessor('opponentShort', {
    id: 'opponent',
    header: 'Oponente',
    cell: ({ getValue }) => (
      <span className="font-mono text-[13px] text-text-secondary">{getValue()}</span>
    ),
  }),

  col.accessor('amount', {
    id: 'entryAmount',
    header: 'Importe',
    cell: ({ row }) => {
      const isWin = row.original.result === 'won';
      return (
        <span
          className={cn(
            'font-mono text-[13px] font-semibold',
            isWin ? 'text-accent' : 'text-danger',
          )}
        >
          {isWin ? '+' : '-'}
          {row.original.amount} USDC
        </span>
      );
    },
  }),

  col.accessor('result', {
    id: 'result',
    header: 'Resultado',
    cell: ({ getValue }) => {
      const isWin = getValue() === 'won';
      return (
        <span
          className={cn(
            'inline-flex w-[88px] items-center justify-center rounded-full py-1',
            'font-body text-[12px] font-semibold',
            isWin
              ? 'bg-[var(--history-result-won-bg)] text-accent'
              : 'bg-[var(--history-result-lost-bg)] text-danger',
          )}
        >
          {isWin ? 'Victoria' : 'Derrota'}
        </span>
      );
    },
  }),

  col.accessor('relativeTime', {
    id: 'resolvedAt',
    header: 'Fecha',
    cell: ({ getValue }) => (
      <span className="font-body text-[13px] text-text-dimmed">{getValue()}</span>
    ),
  }),

  col.display({
    id: 'tx',
    header: 'Verificar',
    cell: ({ row }) => {
      const { txHash, gameName, relativeTime } = row.original;
      const isValidTxHash = /^0x[\da-fA-F]{64}$/.test(txHash ?? '');
      if (!isValidTxHash) return null;
      const explorerUrl = `${RONIN_EXPLORER_BASE}/${txHash}`;
      return (
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'inline-flex items-center gap-1',
            'font-body text-[12px] text-text-dimmed',
            'hover:text-text-secondary transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:rounded-sm',
          )}
          aria-label={`Ver transacción en explorador — ${gameName} ${relativeTime}`}
        >
          <ArrowSquareOut size={14} weight="light" aria-hidden="true" />
          Ver
        </a>
      );
    },
  }),
];
