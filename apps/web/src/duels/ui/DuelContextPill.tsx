import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import type { DuelOutcome } from '@/duels/types';

interface DuelContextPillProps {
  gameName: string;
  GameIcon: Icon;
  phase: 'resolving' | 'result';
  outcome?: DuelOutcome;
  entryAmount: string;
  prizeAmount?: string;
  tierLabel: string;
  className?: string;
}

export function DuelContextPill({
  gameName,
  GameIcon,
  phase,
  outcome,
  entryAmount,
  prizeAmount,
  tierLabel,
  className,
}: DuelContextPillProps) {
  return (
    <div
      className={cn(
        'flex h-max w-max items-center gap-3 rounded-full px-5 py-2',
        'border border-[var(--border)] bg-background-surface',
        className,
      )}
      aria-label={`Contexto del duelo: ${gameName}, ${phase === 'resolving' ? `entrada ${entryAmount} USDC` : outcome === 'win' ? `ganaste ${prizeAmount} USDC` : `perdiste ${entryAmount} USDC`}`}
    >
      {/* Game section */}
      <div className="flex items-center gap-2">
        <GameIcon size={16} weight="light" className="text-accent" aria-hidden="true" />
        <span className="font-display text-[13px] font-medium text-text-secondary">
          {gameName}
        </span>
      </div>

      {/* Dot separator */}
      <div className="h-1 w-1 rounded-full bg-border-bright" aria-hidden="true" />

      {/* Amount section — phase-dependent */}
      {phase === 'resolving' ? (
        <div className="flex items-baseline gap-1">
          <span className="font-mono text-[13px] font-semibold text-foreground">{entryAmount}</span>
          <span className="font-mono text-[11px] font-medium text-text-muted">USDC</span>
          <span className="font-body text-[12px] text-text-muted ml-0.5">entrada</span>
        </div>
      ) : outcome === 'win' ? (
        <div className="flex items-baseline gap-1">
          <span className="font-body text-[13px] text-text-secondary">Ganaste</span>
          <span className="font-mono text-[13px] font-semibold text-duel-result-win">
            +{prizeAmount}
          </span>
          <span className="font-mono text-[11px] font-medium text-duel-result-win">USDC</span>
        </div>
      ) : (
        <div className="flex items-baseline gap-1">
          <span className="font-body text-[13px] text-text-secondary">Perdiste</span>
          <span className="font-mono text-[13px] font-semibold text-danger">-{entryAmount}</span>
          <span className="font-mono text-[11px] font-medium text-danger">USDC</span>
        </div>
      )}

      {/* Dot separator */}
      <div className="h-1 w-1 rounded-full bg-border-bright" aria-hidden="true" />

      {/* Tier badge */}
      <span
        className={cn(
          'rounded-full px-2.5 py-1',
          'font-body text-[11px] font-semibold text-accent',
          'border border-[var(--accent-border-subtle)] bg-[var(--accent-bg-subtle)]',
        )}
      >
        {tierLabel}
      </span>
    </div>
  );
}
