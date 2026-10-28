'use client';

import { shortAddress } from '@/duels/ui/DuelScoreboard';
import { cn } from '@/shared/lib/cn';

interface ResultStripProps {
  gameName: string;
  playerResult: string;
  opponentResult: string;
  isWin: boolean;
  playerAddress: string;
  opponentAddress: string;
}

/**
 * Horizontal result strip (frame 05/06, "Result Strip").
 *
 * Three sections:
 *   — Left  (220px): "TÚ" label + player result
 *   — Middle (240px): game name + game type
 *   — Right (220px): "RIVAL" label + opponent result, right-aligned
 *
 * The strip uses `$background-surface` fill with `$line` stroke.
 * Widths are `max-w` to allow mobile scaling.
 */
export function ResultStrip({
  gameName,
  playerResult,
  opponentResult,
  isWin,
  playerAddress,
  opponentAddress,
}: ResultStripProps) {
  return (
    <div
      className="flex w-full max-w-[820px] items-stretch justify-between rounded-xl bg-surface p-[20px_28px]"
      style={{ border: '1px solid var(--line)' }}
    >
      {/* TÚ */}
      <div className="flex max-w-[220px] flex-1 flex-col gap-1">
        <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-muted">
          TÚ
        </span>
        <span
          className={cn(
            'font-mono text-[38px] font-medium leading-none tabular-nums',
            isWin ? 'text-[#3DDC97]' : 'text-[#FF6B7A]',
          )}
        >
          {playerResult}
        </span>
        <span className="font-mono text-[11px] text-text-muted tabular-nums">
          {shortAddress(playerAddress)}
        </span>
      </div>

      {/* MIDDLE — game name */}
      <div className="flex max-w-[240px] flex-[2] flex-col items-center gap-[5px]">
        <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-muted">
          {gameName}
        </span>
        <span className="font-display text-[14px] font-semibold text-text-muted">vs</span>
      </div>

      {/* RIVAL */}
      <div className="flex max-w-[220px] flex-1 flex-col items-end gap-1">
        <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-muted">
          RIVAL
        </span>
        <span
          className={cn(
            'font-mono text-[38px] font-medium leading-none tabular-nums',
            isWin ? 'text-[#FF6B7A]' : 'text-[#3DDC97]',
          )}
        >
          {opponentResult}
        </span>
        <span className="font-mono text-[11px] text-text-muted tabular-nums">
          {shortAddress(opponentAddress)}
        </span>
      </div>
    </div>
  );
}
