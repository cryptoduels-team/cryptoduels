import type { Icon } from '@phosphor-icons/react';
import type { DuelOutcome, DuelPhase } from '@/duels/types';
import { cn } from '@/shared/lib/cn';

function buildContextLabel(
  gameName: string,
  phase: string,
  outcome: string | undefined,
  entryAmount: string,
  prizeAmount: string | undefined,
): string {
  if (phase !== 'result') return `Contexto del duelo: ${gameName}, entrada ${entryAmount} USDC`;
  if (outcome === 'win') return `Contexto del duelo: ${gameName}, ganaste ${prizeAmount} USDC`;
  if (outcome === 'draw') return `Contexto del duelo: ${gameName}, tablas, fondos devueltos`;
  return `Contexto del duelo: ${gameName}, perdiste ${entryAmount} USDC`;
}

interface DuelContextPillProps {
  gameName: string;
  GameIcon: Icon;
  phase: DuelPhase;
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
    // biome-ignore lint/a11y/useSemanticElements: inline pill is not a thematic section — region role without landmark weight
    <div
      role="region"
      className={cn(
        'flex h-max w-max items-center gap-3 rounded-full px-5 py-2',
        'border border-[var(--border)] bg-background-surface',
        className,
      )}
      aria-label={buildContextLabel(gameName, phase, outcome, entryAmount, prizeAmount)}
    >
      {/* Game section */}
      <div className="flex items-center gap-2">
        <GameIcon size={16} weight="light" className="text-accent" aria-hidden="true" />
        <span className="font-display text-[13px] font-medium text-text-secondary">{gameName}</span>
      </div>

      {/* Dot separator */}
      <div className="h-1 w-1 rounded-full bg-border-bright" aria-hidden="true" />

      {/* Amount section — phase-dependent */}
      {phase !== 'result' ? (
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
      ) : outcome === 'draw' ? (
        <div className="flex items-baseline gap-1">
          <span className="font-body text-[13px] text-text-secondary">Tablas</span>
          <span className="font-mono text-[13px] font-semibold text-duel-result-draw">+0.00</span>
          <span className="font-mono text-[11px] font-medium text-duel-result-draw">USDC</span>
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
          'border border-accent-border-subtle bg-accent-bg-subtle',
        )}
      >
        {tierLabel}
      </span>
    </div>
  );
}
