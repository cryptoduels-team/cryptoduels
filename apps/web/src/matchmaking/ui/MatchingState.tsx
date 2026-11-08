'use client';

import { m } from 'motion/react';
import { BackToLobbyButton } from '@/matchmaking/ui/BackToLobbyButton';
import { motionDurationS } from '@/shared/lib/motion-tokens';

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

      {/* Spinner — linear infinite loop at the loop token */}
      <m.span
        className="inline-block size-5 rounded-full border-2 border-[var(--accent-border-translucent)] border-t-accent"
        style={{ willChange: 'transform' }}
        animate={{ scale: [0.85, 1.15, 0.85] as number[] }}
        transition={{ duration: motionDurationS.loop, repeat: Infinity, ease: 'linear' }}
        role="status"
        aria-live="polite"
        aria-label="Emparejando, esperando confirmación"
      />

      {/* Cancel / back to lobby */}
      <BackToLobbyButton onClick={onCancel} />
    </div>
  );
}
