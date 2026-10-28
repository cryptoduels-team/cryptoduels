/**
 * Column definitions for the duel history table — 8 columns in frame 10 order.
 *
 * Frame 10 columns: DUELO · JUEGO · TIER · RIVAL · RESULTADO · BOTE ·
 *   TRANSACCIÓN · FECHA
 *
 * Column widths (px): 110 · 170 · 70 · 150 · 130 · 110 · 160 · auto
 * (enforced by HistoryTable, not here — columnDef only carries the label).
 *
 * Handoff §9: tabla semántica, encabezados anunciados con `<th>`.
 */

import {
  ArrowSquareOutIcon,
  CoinIcon,
  DiceFiveIcon,
  HandPeaceIcon,
  QuestionIcon,
  TrendUpIcon,
} from '@phosphor-icons/react/dist/ssr';
import { createColumnHelper, type stockFeatures } from '@tanstack/react-table';
import type { GameId } from '@/history/data/types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

// ── Icons ──

const GAME_ICON: Record<GameId, typeof CoinIcon> = {
  'coin-flip': CoinIcon,
  'dice-roll': DiceFiveIcon,
  'higher-lower': TrendUpIcon,
  'rock-paper-scissors': HandPeaceIcon,
};

const GAME_COLOR: Record<GameId, string> = {
  'coin-flip': 'text-[var(--game-coin-flip,#3DDC97)]',
  'dice-roll': 'text-[var(--game-dice-roll,#F5A524)]',
  'higher-lower': 'text-[var(--game-higher-lower,#5AA2F0)]',
  'rock-paper-scissors': 'text-[var(--game-rock-paper-scissors,#F4552B)]',
};

const col = createColumnHelper<
  typeof stockFeatures,
  {
    gameId: GameId;
    gameName: string;
    id: string;
    tier: number;
    opponentShort: string;
    result: string;
    amount: string;
    txHash: string;
    relativeTime: string;
  }
>();

// ── Column definitions ──

// biome-ignore lint/suspicious/noExplicitAny: see DataTable.tsx — TanStack Table v9 requires `any` in TValue for heterogeneous column arrays.
export const duelColumns: any[] = [
  // 1 · DUELO — game id
  col.display({
    id: 'duelId',
    header: 'Duelo',
    cell: ({ row }) => (
      <span className="font-mono text-[13px] tabular-nums text-text-secondary">{`#${row.original.id}`}</span>
    ),
  }),

  // 2 · JUEGO — icon + name
  col.display({
    id: 'game',
    header: 'Juego',
    cell: ({ row }) => {
      const { gameId, gameName } = row.original;
      const Icon = GAME_ICON[gameId];
      if (!Icon) {
        return (
          <div className="flex items-center gap-2">
            <QuestionIcon size={16} weight="light" className="text-text-muted" aria-hidden="true" />
            <span className="font-body text-[13px] font-medium text-foreground/90">{gameName}</span>
          </div>
        );
      }
      return (
        <div className="flex items-center gap-[7px]">
          <Icon size={16} weight="light" className={GAME_COLOR[gameId]} aria-hidden="true" />
          <span className="font-body text-[13px] font-medium text-foreground/90">{gameName}</span>
        </div>
      );
    },
  }),

  // 3 · TIER
  col.display({
    id: 'tier',
    header: 'Tier',
    cell: ({ row }) => (
      <span className="font-body text-[13px] font-medium text-foreground/90">
        {row.original.tier}
      </span>
    ),
  }),

  // 4 · RIVAL
  col.display({
    id: 'rival',
    header: 'Rival',
    cell: ({ row }) => (
      <span className="font-mono text-[13px] text-text-secondary">
        {row.original.opponentShort}
      </span>
    ),
  }),

  // 5 · RESULTADO
  col.display({
    id: 'resultado',
    header: 'Resultado',
    cell: ({ row }) => {
      const { result } = row.original;
      if (result === 'won') {
        return (
          <span className="inline-flex items-center justify-center rounded-full py-1 font-body text-[12px] font-semibold text-win">
            Ganaste
          </span>
        );
      }
      if (result === 'refunded') {
        return (
          <span className="inline-flex items-center justify-center rounded-full py-1 font-body text-[12px] font-semibold text-text-muted">
            Reembolsado
          </span>
        );
      }
      return (
        <span className="inline-flex items-center justify-center rounded-full py-1 font-body text-[12px] font-semibold text-loss">
          Perdiste
        </span>
      );
    },
  }),

  // 6 · BOTE
  col.display({
    id: 'bote',
    header: 'Bote',
    cell: ({ row }) => {
      const isWin = row.original.result === 'won';
      return (
        <span
          className={`font-mono text-[13px] font-semibold tabular-nums ${isWin ? 'text-win' : 'text-loss'}`}
        >
          {isWin ? '+' : '-'}
          {row.original.amount} USDC
        </span>
      );
    },
  }),

  // 7 · TRANSACCIÓN — explorer link
  col.display({
    id: 'transaccion',
    header: 'Transacción',
    cell: ({ row }) => {
      const { txHash } = row.original;
      const valid = /^0x[\da-fA-F]{64}$/.test(txHash ?? '');
      if (!valid) return null;
      return (
        <a
          href={`${RONIN_EXPLORER_BASE}/${txHash}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-body text-[12px] text-text-dimmed hover:text-text-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:rounded-sm"
          aria-label={`Ver transacción en explorador`}
        >
          <ArrowSquareOutIcon size={14} weight="light" aria-hidden="true" />
          Ver
        </a>
      );
    },
  }),

  // 8 · FECHA
  col.display({
    id: 'fecha',
    header: 'Fecha',
    cell: ({ row }) => (
      <span className="font-body text-[13px] text-text-dimmed">{row.original.relativeTime}</span>
    ),
  }),
];
