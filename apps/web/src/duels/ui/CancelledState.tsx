import { ArrowsClockwiseIcon, InfoIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import type { DuelCancelReason } from '@/duels/types';

interface CancelledStateProps {
  reason: DuelCancelReason;
  /**
   * Amount actually credited back to the player, formatted (e.g. "4.55").
   *
   * It is NOT the entry amount: an expiry keeps the entry fee and pays the
   * keeper bounty, so the refund is ~91 % of what the player put in. Showing the
   * entry here would be a lie the contract contradicts.
   */
  refundedAmount?: string;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

const REASON_LABEL: Record<DuelCancelReason, string> = {
  emergency: 'Cancelado por seguridad',
  expired: 'Duelo expirado',
  dispute: 'Anulado por disputa',
};

/**
 * One sentence per reason, true at the moment it is displayed.
 *
 * An expiry refunds only part of the entry: the contract keeps the entry fee and
 * pays the keeper bounty. When the exact figure is not known here (the frontend
 * and the chain disagree on tier configuration), the sentence says so instead of
 * inventing a number — the number is optional for that reason.
 */
function reasonExplanation(reason: DuelCancelReason, refundedAmount?: string) {
  const amount = refundedAmount ? (
    <span className="tabular-nums font-mono font-semibold text-foreground">
      {refundedAmount} USDC
    </span>
  ) : null;
  switch (reason) {
    case 'emergency':
      return (
        <>
          El operador canceló el duelo por seguridad. El importe{amount ? <> de {amount}</> : null}{' '}
          ya está de vuelta en tu saldo de CryptoDuels.
        </>
      );
    case 'expired':
      return (
        <>
          El duelo superó su plazo de expiración on-chain y el reembolso
          {amount ? <> de {amount}</> : null} ya está en tu saldo de CryptoDuels. Es un importe
          parcial: se descuentan la comisión de entrada y el coste del reembolso.
        </>
      );
    case 'dispute':
      return (
        <>
          Al no haber acuerdo entre los jugadores, el duelo se ha anulado: el importe
          {amount ? <> de {amount}</> : null} se devuelve en su totalidad y sin comisión. El
          reembolso se procesa en cadena.
        </>
      );
  }
}

/**
 * Terminal state shown when a duel is force-cancelled before it resolves (the
 * Duel Reaper emergency-cancels a duel whose VRF callback never arrived). The
 * escrow is refunded on-chain; this screen tells the duelist that and offers a
 * way forward instead of leaving them stuck on "Resolviendo…".
 */
export function CancelledState({
  reason,
  refundedAmount,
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
          {reasonExplanation(reason, refundedAmount)}
        </p>
      </div>

      <div className="flex w-full flex-col gap-4">
        <m.button
          type="button"
          onClick={onPlayAgain}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 py-3 font-display text-[15px] font-semibold text-accent-foreground transition-colors duration-[var(--motion-interaction)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowsClockwiseIcon size={18} weight="light" aria-hidden="true" />
          Jugar de nuevo
        </m.button>
        <m.button
          type="button"
          onClick={onBackToLobby}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-surface-elevated px-6 py-3 font-display text-[15px] font-medium text-text-secondary transition-colors duration-[var(--motion-interaction)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Volver al lobby
        </m.button>
      </div>
    </div>
  );
}
