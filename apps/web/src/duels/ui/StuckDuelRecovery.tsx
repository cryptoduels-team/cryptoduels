'use client';

import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/dist/ssr';
import { CHAIN_ID } from '@/contracts/addresses';
import { useRecoverStuckDuel, useStuckDuel } from '@/duels/use-recover-stuck-duel';
import { explorerTxUrl } from '@/shared/lib/explorer';
import { TxExplorerLink } from '@/shared/ui/TxExplorerLink';

const BUTTON_LABEL: Partial<Record<'idle' | 'signing' | 'pending' | 'done' | 'failed', string>> = {
  signing: 'Firmando…',
  pending: 'Confirmando…',
};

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
    const txUrl =
      recovery.txHash !== undefined ? explorerTxUrl(CHAIN_ID, recovery.txHash) : undefined;
    return (
      <div className="flex flex-col items-center gap-1" role="status">
        <p className="font-body text-[13px] text-accent">
          Fondos recuperados — vuelve al lobby para verlos en tu saldo.
        </p>
        {txUrl !== undefined && (
          <TxExplorerLink
            txUrl={txUrl}
            className="font-body text-[12px] text-text-muted underline"
          />
        )}
      </div>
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
        {BUTTON_LABEL[recovery.step] ?? 'Recuperar fondos'}
      </button>
      {recovery.error !== null && (
        <p className="font-body text-[12px] text-danger" role="alert">
          {recovery.error}
          {/* A reverted (or sent-but-unverified) expireDuel is on-chain: the
              hash is kept and linked so the player can verify the outcome. */}
          {recovery.txHash !== undefined && (
            <>
              {' '}
              <TxExplorerLink
                txUrl={explorerTxUrl(CHAIN_ID, recovery.txHash)}
                className="font-body text-[12px] text-text-muted underline"
              />
            </>
          )}
        </p>
      )}
    </div>
  );
}
