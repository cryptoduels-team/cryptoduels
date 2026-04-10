'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';
import { spring } from '@/shared/lib/motion';

type CardVariant = 'resolving' | 'winner' | 'loser' | 'draw';

interface DuelPlayerCardProps {
  variant: CardVariant;
  address: string;
  label: string;
  resultText?: string;
  isYou: boolean;
}

function AddressDisplay({
  address,
  label,
  isYou,
}: {
  address: string;
  label: string;
  isYou: boolean;
}) {
  const dotColor = isYou ? 'bg-accent' : 'bg-opponent-blue';
  const labelColor = isYou ? 'text-accent' : 'text-opponent-blue';

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex items-center gap-1.5">
        <span className={cn('h-1.5 w-1.5 rounded-full', dotColor)} aria-hidden="true" />
        <span className={cn('font-display text-[12px] font-semibold', labelColor)}>{label}</span>
      </div>
      <span className="font-mono text-[11px] text-text-muted">{truncateAddress(address)}</span>
    </div>
  );
}

function ResultBadge({ variant }: { variant: 'winner' | 'loser' | 'draw' }) {
  if (variant === 'winner') {
    return (
      <span
        role="status"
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
  if (variant === 'draw') {
    return (
      <span
        role="status"
        className={cn(
          'rounded-full px-3 py-1',
          'font-display text-[11px] font-semibold uppercase tracking-wider text-duel-result-draw',
          'border border-[var(--duel-badge-draw-border)] bg-[var(--duel-badge-draw-bg)]',
        )}
        aria-label="Tablas"
      >
        Tablas
      </span>
    );
  }
  return (
    <span
      role="status"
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
      role="status"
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
        : variant === 'draw'
          ? 'var(--duel-card-border-draw)'
          : isYou
            ? 'var(--duel-card-border-resolving-player)'
            : 'var(--duel-card-border-resolving-opponent)';

  const boxShadow =
    variant === 'winner'
      ? '0 0 30px var(--duel-card-glow-winner), 0 1px 0 var(--inset-highlight) inset'
      : '0 1px 0 var(--inset-highlight) inset';

  const outerBg = 'var(--duel-card-bg)';
  const innerBg =
    variant === 'loser' || variant === 'draw' ? 'var(--duel-card-bg)' : 'var(--duel-card-inner-bg)';

  const isLoser = variant === 'loser';
  const _isDraw = variant === 'draw';
  const isResolving = variant === 'resolving';

  return (
    <article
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
        {/* Resolving ↔ Result: AnimatePresence for smooth variant transitions */}
        <AnimatePresence mode="wait">
          {isResolving ? (
            <motion.div
              key="resolving"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={spring.smooth}
            >
              <ResolvingPlaceholder />
            </motion.div>
          ) : resultText ? (
            <motion.div
              key="result"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={spring.bouncy}
              className="flex flex-col items-center gap-1"
            >
              <span
                role="status"
                className={cn(
                  'text-center font-bold leading-none',
                  // Short values (numbers 1-100): large mono. Long text (Jaque mate): smaller display.
                  resultText.length <= 3 ? 'font-mono text-[40px]' : 'font-display text-[22px]',
                  variant === 'winner'
                    ? 'text-duel-result-win'
                    : variant === 'draw'
                      ? 'text-duel-result-draw'
                      : 'text-duel-result-lose',
                )}
                aria-label={`Resultado: ${resultText}`}
              >
                {resultText}
              </span>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Address + label */}
        <AddressDisplay address={address} label={label} isYou={isYou} />

        {/* Winner/Loser badge — shown on result variants */}
        {(variant === 'winner' || variant === 'loser' || variant === 'draw') && (
          <ResultBadge variant={variant} />
        )}

        {/* Resolving status line */}
        {isResolving && (
          <span className="font-body text-[12px] text-text-dimmed text-center">
            Esperando VRF...
          </span>
        )}
      </div>
    </article>
  );
}
