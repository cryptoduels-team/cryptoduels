import {
  Coin,
  DiceFive,
  TrendUp,
  ArrowSquareOut,
} from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';
import type { DuelRecord } from '@/history/data/types';

const RONIN_EXPLORER_BASE = 'https://app.roninchain.com/tx';

const GAME_ICON_MAP = {
  'coin-flip': Coin,
  'dice-roll': DiceFive,
  'higher-lower': TrendUp,
} as const;

const GAME_ICON_COLOR = {
  'coin-flip': 'text-game-coin-flip',
  'dice-roll': 'text-game-dice-roll',
  'higher-lower': 'text-game-higher-lower',
} as const;

interface DuelTableRowProps {
  duel: DuelRecord;
  isAlt: boolean;
}

export function DuelTableRow({ duel, isAlt }: DuelTableRowProps) {
  const GameIcon = GAME_ICON_MAP[duel.gameId];
  const iconColor = GAME_ICON_COLOR[duel.gameId];
  const isWin = duel.result === 'won';
  const explorerUrl = `${RONIN_EXPLORER_BASE}/${duel.txHash}`;

  return (
    <tr
      className={cn(
        'transition-colors hover:bg-white/[0.025]',
        isAlt && 'bg-[var(--history-row-alt)]',
      )}
    >
      {/* Game */}
      <td className="px-5 py-[14px]" style={{ width: '240px' }}>
        <div className="flex items-center gap-2">
          <GameIcon
            size={16}
            weight="light"
            className={iconColor}
            aria-hidden="true"
          />
          <span className="font-body text-[13px] font-medium text-foreground/90">
            {duel.gameName}
          </span>
        </div>
      </td>

      {/* Opponent */}
      <td className="px-5 py-[14px]" style={{ width: '240px' }}>
        <span className="font-mono text-[13px] text-text-secondary">
          {duel.opponentShort}
        </span>
      </td>

      {/* Result badge */}
      <td className="px-5 py-[14px]" style={{ width: '140px' }}>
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
      </td>

      {/* Amount */}
      <td className="px-5 py-[14px]" style={{ width: '180px' }}>
        <span
          className={cn(
            'font-mono text-[13px] font-semibold',
            isWin ? 'text-accent' : 'text-danger',
          )}
        >
          {isWin ? '+' : '-'}{duel.amount} USDC
        </span>
      </td>

      {/* Date */}
      <td className="px-5 py-[14px]" style={{ width: '140px' }}>
        <span className="font-body text-[13px] text-text-dimmed">
          {duel.relativeTime}
        </span>
      </td>

      {/* Explorer link */}
      <td className="px-5 py-[14px]" style={{ width: '100px' }}>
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
          aria-label={`Ver transacción en explorador — ${duel.gameName} ${duel.relativeTime}`}
        >
          <ArrowSquareOut size={14} weight="light" aria-hidden="true" />
          Ver
        </a>
      </td>
    </tr>
  );
}
