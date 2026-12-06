/**
 * CommitRequiredCard — auto-commit UX (odd/tasks/auto-commit-flow.md S2/S3/S4).
 *
 * The commit step used to be a manual CTA with a dominant 90 s countdown
 * (commit-required-ux.md S1/S2). The player already chose to play when they
 * signed `enterQueue`, so the manual "Crear duelo" button and the countdown
 * as the primary surface are removed: the card fires `createDuelFromQueue`
 * automatically once on mount and renders what the player actually needs to
 * know — that their wallet is about to ask for confirmation, and a secondary
 * "waiting for opponent" line with the window that remains.
 *
 * Invariants kept: the signing path is the SAME hook (`useCreateDuelFromQueue`)
 * — exactly one commit implementation; each signature still pays its own gas +
 * VRF fee from the player's account (ADR-0022/0036, S5 of the feature doc);
 * first-creator-wins on-chain.
 */

'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, ClockIcon } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { truncateAddress, useRemainingSeconds } from '@/queue/ui/QueueCountdown';
import { TxStatusNotice } from '@/queue/ui/TxStatusNotice';
import { useCreateDuelFromQueue } from '@/queue/useCreateDuelFromQueue';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import type { CommitRequired } from '@/ws/state/game-state';

export function CommitRequiredCard({ commitRequired }: { commitRequired: CommitRequired }) {
  const { address } = useWallet();
  const createDuel = useCreateDuelFromQueue();
  const commitRemaining = useRemainingSeconds(commitRequired.expiresAt);

  const isCreating = createDuel.step === 'signing' || createDuel.step === 'pending';
  const canCreate = address != null;
  const commitGameLabel = GAME_META[commitRequired.gameType as GameType]?.name ?? 'Juego';

  // Auto-commit once per pairing (S2). The ref guards StrictMode's
  // double-effect: two fires would race the wallet prompt and the
  // in-flight lock inside the hook. An expired window never fires —
  // the worker's sweeper re-queues the pair, and the
  // createDuelFromQueue would revert NotReady on-chain (S6).
  const firedRef = useRef(false);
  useEffect(() => {
    if (firedRef.current || !canCreate || commitRemaining <= 0) return;
    if (createDuel.step !== 'idle') return;
    firedRef.current = true;
    createDuel.create({
      p1: address as `0x${string}`,
      p2: commitRequired.opponent as `0x${string}`,
      gameType: commitRequired.gameType,
      tierId: commitRequired.tier,
    });
    // commitRequired is the pairing identity: a NEW pairing remounts the
    // card (keyed upstream), so the fire-once ref resets with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commitRequired is the pairing identity; create is stable from the hook
  }, [
    canCreate,
    createDuel.create,
    commitRequired.tier,
    commitRemaining,
    createDuel.step,
    commitRequired.opponent,
    commitRequired.gameType,
    address,
  ]);

  return (
    <article
      className={cn(
        'w-full max-w-[360px] rounded-3xl border border-accent/40 bg-surface-elevated/50 p-5 sm:p-6',
        'transition-colors duration-[var(--motion-interaction)]',
      )}
      aria-label="Emparejamiento encontrado"
    >
      <header className="flex items-center gap-2.5">
        <CheckCircleIcon size={20} weight="fill" className="text-accent" aria-hidden="true" />
        <h2 className="font-display text-[16px] font-semibold text-foreground">
          ¡Emparejamiento encontrado!
        </h2>
      </header>

      {/* Opponent + game/tier */}
      <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">
        <div>
          <dt className="text-text-dimmed">Rival</dt>
          <dd className="font-mono text-[13px] text-foreground">
            {truncateAddress(commitRequired.opponent as `0x${string}`)}
          </dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Juego</dt>
          <dd className="font-medium text-foreground">{commitGameLabel}</dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Tier</dt>
          <dd className="font-medium text-foreground">{commitRequired.tier}</dd>
        </div>
      </dl>

      <TxStatusNotice step={createDuel.step} error={createDuel.error} txHash={createDuel.txHash} />

      {/* S3: the 90 s window is a secondary status, not the primary surface.
          It only shows while waiting (own signature in flight or done) and
          the window is the worker's re-queue timer, not a manual deadline. */}
      {!isCreating && createDuel.step !== 'failed' && commitRemaining > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <ClockIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
          <p className="text-[13px] text-text-secondary">Esperando confirmación del rival.</p>
        </div>
      )}
      {commitRemaining <= 0 && (
        <p className="mt-3 text-center text-[13px] text-text-dimmed">
          Emparejamiento expirado. Volviendo a la cola…
        </p>
      )}

      {isCreating && (
        <p
          className={cn(
            'mt-3 text-center text-[13px] font-medium text-foreground',
            'animate-pulse',
          )}
        >
          Confirma la transacción en tu billetera…
        </p>
      )}
    </article>
  );
}
