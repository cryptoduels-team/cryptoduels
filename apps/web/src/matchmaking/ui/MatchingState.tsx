'use client';

import { ArrowCircleLeftIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface MatchingStateProps {
  onCancel: () => void;
}

/**
 * MatchingState — shown when the server has sent `match:pending` but
 * `match:found` has not yet arrived (on-chain duel creation in progress).
 *
 * Replaces the frozen SearchingState that previously rendered during this
 * phase with no indication of progress (engram #1811).
 */
export function MatchingState({ onCancel }: MatchingStateProps) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
      {/* Status heading */}
      <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground text-center">
        Emparejando…
      </h2>

      {/* Subtitle */}
      <p className="font-body text-[15px] font-normal text-text-secondary text-center max-w-[280px]">
        Oponente encontrado, preparando duelo…
      </p>

      {/* Spinner — spring pulse in continuous loop */}
      <m.span
        className="inline-block size-5 rounded-full border-2 border-[var(--accent-border-translucent)] border-t-accent"
        style={{ willChange: 'transform' }}
        animate={{ scale: [0.85, 1.15, 0.85] as number[] }}
        transition={{ ...spring.gentle, repeat: Infinity }}
        role="status"
        aria-live="polite"
        aria-label="Emparejando, esperando confirmación"
      />

      {/* Cancel / back to lobby */}
      <m.button
        type="button"
        onClick={onCancel}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        transition={spring.press}
        className={cn(
          'mt-2 flex h-[46px] items-center gap-2 rounded-full px-8',
          'bg-transparent font-display text-[15px] font-semibold text-danger',
          'border border-[var(--danger-border-muted)]',
          'hover:bg-danger/5 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        aria-label="Cancelar y volver al lobby"
      >
        <ArrowCircleLeftIcon size={16} weight="light" aria-hidden="true" />
        Volver al lobby
      </m.button>
    </div>
  );
}
