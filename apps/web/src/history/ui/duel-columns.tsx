import type { Icon } from '@phosphor-icons/react';
import {
  ArrowSquareOutIcon,
  CoinIcon,
  DiceFiveIcon,
  HandPeaceIcon,
  QuestionIcon,
  TrendUpIcon,
} from '@phosphor-icons/react/dist/ssr';
import { type ColumnDef, createColumnHelper } from '@tanstack/react-table';

/** The shared table features, taken from the module rather than a named type import. */
type TableFeatures = typeof import('@tanstack/react-table').stockFeatures;

import type { DuelRecord, GameId } from '@/history/data/types';
import { cn } from '@/shared/lib/cn';
import { explorerTxUrl } from '@/shared/lib/explorer';

const GAME_ICON_MAP: Record<GameId, Icon> = {
  'coin-flip': CoinIcon,
  'dice-roll': DiceFiveIcon,
  'higher-lower': TrendUpIcon,
  'rock-paper-scissors': HandPeaceIcon,
};

const GAME_ICON_COLOR: Record<GameId, string> = {
  'coin-flip': 'text-game-coin-flip',
  'dice-roll': 'text-game-dice-roll',
  'higher-lower': 'text-game-higher-lower',
  'rock-paper-scissors': 'text-game-rock-paper-scissors',
};

const col = createColumnHelper<TableFeatures, DuelRecord>();

// biome-ignore lint/suspicious/noExplicitAny: see DataTable.tsx — TanStack Table v9 requires `any` in TValue for heterogeneous column arrays (mixed accessor value types).
export function duelColumns(chainId: number): ColumnDef<TableFeatures, DuelRecord, any>[] {
  return [
    col.display({
      id: 'game',
      header: 'Juego',
      cell: ({ row }) => {
        const { gameId, gameName } = row.original;
        const GameIcon = GAME_ICON_MAP[gameId];
        const iconColor = GAME_ICON_COLOR[gameId];
        if (!GameIcon) {
          console.warn(
            JSON.stringify({ action: 'unknown_game_id', gameId, timestamp: Date.now() }),
          );
          return (
            <div className="flex items-center gap-2">
              <QuestionIcon
                size={16}
                weight="light"
                className="text-text-dimmed"
                aria-hidden="true"
              />
              <span className="font-body text-[13px] font-medium text-foreground/90">
                {gameName}
              </span>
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
        const explorerUrl = explorerTxUrl(chainId, txHash ?? '');
        // An empty cell under a column called "Verificar" reads as a missing value or a
        // bug. A dash says the row rendered and this particular proof has no target.
        if (!explorerUrl) {
          return (
            <span
              role="img"
              className="font-body text-[12px] text-text-dimmed"
              title="Sin enlace al explorador para esta red"
              aria-label="Sin enlace al explorador"
            >
              —
            </span>
          );
        }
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
            <ArrowSquareOutIcon size={14} weight="light" aria-hidden="true" />
            Ver
          </a>
        );
      },
    }),
  ];
}
