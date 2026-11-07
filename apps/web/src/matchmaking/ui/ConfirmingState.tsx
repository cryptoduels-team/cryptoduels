'use client';

import { m } from 'motion/react';
import { BackToLobbyButton } from '@/matchmaking/ui/BackToLobbyButton';
import { motionDurationS } from '@/shared/lib/motion-tokens';

interface ConfirmingStateProps {
  onCancel: () => void;
}

/**
 * ConfirmingState — shown after the pending timeout fires but the duel was
 * actually found (activeDuelId is set). The on-chain confirmation is still
 * pending and the UI must communicate that honestly instead of showing a
 * false "could not match" error.
 *
 * Spanish UI copy — all user-facing text in this repo is Spanish.
 */
export function ConfirmingState({ onCancel }: ConfirmingStateProps) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
      {/* Heading */}
      <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground text-center">
        Duelo encontrado
      </h2>

      {/* Subtitle */}
      <p className="font-body text-[15px] font-normal text-text-secondary text-center max-w-[280px]">
        Confirmando el duelo en la blockchain…
      </p>

      {/* Reassurance line — honest at the 30 s mark: this state is only
          reached once the anti-hang timer has already elapsed. */}
      <p className="font-body text-[13px] font-normal text-text-muted text-center max-w-[280px]">
        Está tardando más de lo habitual. Puedes cancelar si lo prefieres.
      </p>

      {/* Spinner — linear infinite loop at the loop token */}
      <m.span
        className="inline-block size-5 rounded-full border-2 border-[var(--accent-border-translucent)] border-t-accent"
        style={{ willChange: 'transform' }}
        animate={{ scale: [0.85, 1.15, 0.85] as number[] }}
        transition={{ duration: motionDurationS.loop, repeat: Infinity, ease: 'linear' }}
        role="status"
        aria-live="polite"
        aria-label="Confirmando, esperando confirmación"
      />

      {/* Cancel / back to lobby */}
      <BackToLobbyButton onClick={onCancel} />
    </div>
  );
}
