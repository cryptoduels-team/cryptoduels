import { ArrowsClockwiseIcon, InfoIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import type { DuelCancelReason } from '@/duels/types';

interface CancelledStateProps {
  reason: DuelCancelReason;
  /** Entry amount that was refunded, formatted (e.g. "5.00"). */
  entryAmount: string;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

const REASON_LABEL: Record<DuelCancelReason, string> = {
  timeout: 'Tiempo de espera agotado',
  emergency: 'Cancelado por seguridad',
  expired: 'Duelo expirado',
};

/**
 * Terminal state shown when a duel is force-cancelled before it resolves (the
 * Duel Reaper emergency-cancels a duel whose VRF callback never arrived). The
 * escrow is refunded on-chain; this screen tells the duelist that and offers a
 * way forward instead of leaving them stuck on "Resolviendo…".
 */
export function CancelledState({
  reason,
  entryAmount,
  onPlayAgain,
  onBackToLobby,
}: CancelledStateProps) {
  return (
    <div
      className="flex w-full max-w-[420px] flex-col items-center gap-8 text-center"
      aria-live="polite"
      aria-atomic="true"
    >
      <span
        className="flex size-16 items-center justify-center rounded-full bg-surface-elevated"
        aria-hidden="true"
      >
        <InfoIcon size={28} weight="light" className="text-text-secondary" />
      </span>

      <div className="flex flex-col items-center gap-4">
        <h1 className="font-display text-[32px] font-semibold text-foreground">Duelo cancelado</h1>
        <span className="inline-flex items-center gap-2 rounded-full bg-surface-elevated px-3 py-1 font-display text-[11px] font-medium text-text-secondary">
          {REASON_LABEL[reason]}
        </span>
        <p className="font-body text-[15px] leading-relaxed text-text-secondary">
          No se pudo resolver el duelo a tiempo. Tu entrada de{' '}
          <span className="tabular-nums font-mono font-semibold text-foreground">
            {entryAmount} USDC
          </span>{' '}
          se reembolsó a tu saldo.
        </p>
      </div>

      <div className="flex w-full flex-col gap-4">
        <m.button
          type="button"
          onClick={onPlayAgain}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 py-3 font-display text-[15px] font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowsClockwiseIcon size={18} weight="light" aria-hidden="true" />
          Jugar de nuevo
        </m.button>
        <m.button
          type="button"
          onClick={onBackToLobby}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-surface-elevated px-6 py-3 font-display text-[15px] font-medium text-text-secondary transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Volver al lobby
        </m.button>
      </div>
    </div>
  );
}
