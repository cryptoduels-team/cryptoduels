'use client';

import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr';
import { useRecoverStuckDuel, useStuckDuel } from '@/duels/use-recover-stuck-duel';

/**
 * The manual safeguard the director asked for: a stuck duel (ACTIVE past the
 * refund deadline) shows its own "Recuperar fondos" button, so recovery never
 * depends on the keeper being alive. The player triggers the expiry with their
 * own signature and earns the bounty — the same bounty a third-party sweeper
 * would take. Renders nothing until the on-chain deadline actually passed, so
 * an active duel never shows it.
 */
export function StuckDuelRecovery({ duelId }: { duelId: bigint | undefined }) {
  const { isStuck, isLoading } = useStuckDuel(duelId);
  const recovery = useRecoverStuckDuel();

  if (!duelId || isLoading || !isStuck) return null;

  if (recovery.step === 'done') {
    return (
      <p className="font-body text-[13px] text-accent" role="status">
        Fondos recuperados — vuelve al lobby para verlos en tu saldo.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => void recovery.recover(duelId)}
        disabled={recovery.isBusy}
        className="flex items-center gap-2 rounded-full bg-surface-elevated px-5 py-2.5 font-display text-[14px] font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-60"
      >
        <ClockCounterClockwiseIcon size={16} weight="light" aria-hidden="true" />
        {recovery.step === 'signing'
          ? 'Firmando…'
          : recovery.step === 'pending'
            ? 'Confirmando…'
            : 'Recuperar fondos'}
      </button>
      {recovery.error !== null && (
        <p className="font-body text-[12px] text-danger" role="alert">
          {recovery.error}
        </p>
      )}
    </div>
  );
}
