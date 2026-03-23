'use client';

import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';

type CardVariant = 'resolving' | 'winner' | 'loser';

interface DuelPlayerCardProps {
  variant: CardVariant;
  address: string;
  label: string;
  resultText?: string;
  isYou: boolean;
}

function AddressDisplay({ address, label, isYou }: { address: string; label: string; isYou: boolean }) {
  const dotColor = isYou ? 'bg-accent' : 'bg-opponent-blue';
  const labelColor = isYou ? 'text-accent' : 'text-opponent-blue';

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex items-center gap-1.5">
        <span className={cn('h-1.5 w-1.5 rounded-full', dotColor)} aria-hidden="true" />
        <span className={cn('font-display text-[12px] font-semibold', labelColor)}>{label}</span>
      </div>
      <span className="font-mono text-[11px] text-text-muted">
        {truncateAddress(address)}
      </span>
    </div>
  );
}

function ResultBadge({ variant }: { variant: 'winner' | 'loser' }) {
  if (variant === 'winner') {
    return (
      <span
        className={cn(
          'rounded-full px-3 py-1',
          'font-display text-[11px] font-bold uppercase tracking-wider text-accent',
          'border border-[var(--duel-badge-winner-border)] bg-[var(--duel-badge-winner-bg)]',
        )}
        aria-label="Ganador"
      >
        Ganador
      </span>
    );
  }
  return (
    <span
      className={cn(
        'rounded-full px-3 py-1',
        'font-display text-[11px] font-semibold uppercase tracking-wider text-text-dimmed',
        'border border-[var(--duel-badge-loser-border)] bg-[var(--duel-badge-loser-bg)]',
      )}
      aria-label="Perdedor"
    >
      Perdedor
    </span>
  );
}

function ResolvingPlaceholder() {
  return (
    <div
      className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[var(--duel-card-border-neutral)]"
      aria-label="Esperando resultado"
    >
      <span
        className="animate-pulse font-display text-[36px] font-bold text-text-dimmed select-none"
        aria-hidden="true"
      >
        ?
      </span>
    </div>
  );
}

export function DuelPlayerCard({
  variant,
  address,
  label,
  resultText,
  isYou,
}: DuelPlayerCardProps) {
  // Border colors via style prop (CSS specificity lesson)
  const borderColor =
    variant === 'winner'
      ? 'var(--duel-card-border-winner)'
      : variant === 'loser'
        ? 'var(--duel-card-border-loser)'
        : isYou
          ? 'var(--duel-card-border-resolving-player)'
          : 'var(--duel-card-border-resolving-opponent)';

  const boxShadow =
    variant === 'winner'
      ? '0 0 30px var(--duel-card-glow-winner), 0 1px 0 var(--inset-highlight) inset'
      : '0 1px 0 var(--inset-highlight) inset';

  const outerBg = 'var(--duel-card-bg)';
  const innerBg = variant === 'loser' ? 'var(--duel-card-bg)' : 'var(--duel-card-inner-bg)';

  const isLoser = variant === 'loser';
  const isResolving = variant === 'resolving';

  return (
    <div
      role="article"
      aria-label={`Tarjeta de ${label}${resultText ? `: ${resultText}` : ''}`}
      className="rounded-[20px] p-1"
      style={{
        width: 280,
        height: 320,
        background: outerBg,
        border: `2px solid ${borderColor}`,
        boxShadow,
        opacity: isLoser ? 0.65 : 1,
        transition: 'opacity 0.4s ease',
      }}
    >
      {/* Inner card */}
      <div
        className="flex h-full w-full flex-col items-center justify-center gap-4 rounded-[16px] px-5 py-6"
        style={{ background: innerBg }}
      >
        {/* Resolving: "?" pulse placeholder */}
        {isResolving && <ResolvingPlaceholder />}

        {/* Result: large result text */}
        {!isResolving && resultText && (
          <div className="flex flex-col items-center gap-1">
            <span
              className={cn(
                'font-mono text-[40px] font-bold leading-none',
                variant === 'winner' ? 'text-duel-result-win' : 'text-duel-result-lose',
              )}
              aria-label={`Resultado: ${resultText}`}
            >
              {resultText}
            </span>
          </div>
        )}

        {/* Address + label */}
        <AddressDisplay address={address} label={label} isYou={isYou} />

        {/* Winner/Loser badge — shown on result variants */}
        {(variant === 'winner' || variant === 'loser') && (
          <ResultBadge variant={variant} />
        )}

        {/* Resolving status line */}
        {isResolving && (
          <span className="font-body text-[12px] text-text-dimmed text-center">
            Esperando VRF...
          </span>
        )}
      </div>
    </div>
  );
}
