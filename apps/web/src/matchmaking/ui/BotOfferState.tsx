'use client';

/**
 * BotOfferState — Property #8 inline card.
 *
 * Server has determined there is no human opponent within `maxQueueWaitMs`
 * and offers a bot duel via `queue:bot_offered`. The player has `expiresInMs`
 * to accept (`queue:bot_accepted`) or decline (`queue:leave`). On silence the
 * server emits `queue:left` and the UI returns to lobby.
 *
 * Design rules applied:
 *   - Tokens only — no hex literals
 *   - Phosphor Light icons (Robot for offer, Check + X for actions)
 *   - RAE Spanish ("Aceptar oponente bot", "Cancelar búsqueda")
 *   - Soft spring physics on press, no flashy bouncing
 *   - aria-live="polite" + role="timer" for screen readers
 *   - Buttons have distinct accessible names (BO.7)
 */

import { CheckCircle, Robot, XCircle } from '@phosphor-icons/react/dist/ssr';
import { m } from 'framer-motion';
import { formatElapsedTime } from '@/matchmaking/data/matchmaking-data';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface BotOfferStateProps {
  /** Time remaining in the offer window. Re-render on each tick. */
  readonly expiresInMs: number;
  /** Total time the player spent searching before the offer fired. */
  readonly elapsedSeconds: number;
  readonly onAccept: () => void;
  readonly onDecline: () => void;
}

export function BotOfferState({
  expiresInMs,
  elapsedSeconds,
  onAccept,
  onDecline,
}: BotOfferStateProps) {
  const secondsRemaining = Math.max(0, Math.ceil(expiresInMs / 1000));

  return (
    <div
      className="flex flex-col items-center gap-4 max-w-[420px]"
      role="status"
      aria-live="polite"
    >
      <Robot
        size={36}
        weight="light"
        aria-hidden="true"
        className="text-text-secondary"
      />

      <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground text-center">
        Sin oponente humano disponible
      </h2>

      <p className="font-body text-[15px] font-normal text-text-secondary text-center">
        Hemos buscado durante {formatElapsedTime(elapsedSeconds * 1000)}. ¿Quieres aceptar un
        duelo contra un oponente bot?
      </p>

      <div className="flex flex-col items-center gap-1">
        <span
          role="timer"
          aria-label={`Decisión automática en ${secondsRemaining} segundos`}
          className="font-mono text-[20px] font-normal text-text-dimmed tabular-nums"
        >
          {secondsRemaining}
        </span>
        <span className="font-body text-[12px] text-text-muted">
          Decisión automática
        </span>
      </div>

      <div className="mt-2 flex flex-row items-center gap-3">
        <m.button
          type="button"
          onClick={onAccept}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex h-[46px] items-center gap-2 rounded-full px-6',
            'bg-accent font-display text-[14px] font-semibold text-accent-foreground',
            'hover:bg-accent-hover transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
          aria-label="Aceptar oponente bot"
        >
          <CheckCircle size={18} weight="light" aria-hidden="true" />
          Aceptar oponente bot
        </m.button>

        <m.button
          type="button"
          onClick={onDecline}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex h-[46px] items-center gap-2 rounded-full px-6',
            'bg-transparent font-display text-[14px] font-semibold text-text-secondary',
            'border border-[var(--border-subtle)]',
            'hover:bg-background-subtle transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-secondary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          )}
          aria-label="Cancelar búsqueda"
        >
          <XCircle size={18} weight="light" aria-hidden="true" />
          Cancelar búsqueda
        </m.button>
      </div>
    </div>
  );
}
