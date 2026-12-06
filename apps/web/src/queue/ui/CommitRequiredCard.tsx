/**
 * CommitRequiredCard — auto-commit UX (odd/tasks/auto-commit-flow.md S2/S3/S4/S6).
 *
 * The card fires `createDuelFromQueue` automatically when a pairing arrives:
 * the player already chose to play when they signed `enterQueue`, so a manual
 * CTA and a dominant 90 s countdown are unnecessary steps. What remains pinned
 * here:
 *  - fires exactly once per pairing, with the exact pairing args;
 *  - a NEW pairing (or a route remount) fires again — the fired stamp is keyed
 *    by pairing identity (opponent+expiresAt), not by component instance;
 *  - an expired commit window never fires (the worker re-queues the pair);
 *  - a wallet rejection renders as a deliberate decline, never a system error.
 *
 * The signing path is still the single hook (`useCreateDuelFromQueue`); this
 * card adds the auto-trigger, no new signing logic.
 */

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { CheckCircleIcon, ClockIcon } from '@phosphor-icons/react';
import { useEffect } from 'react';
import { truncateAddress, useRemainingSeconds } from '@/queue/ui/QueueCountdown';
import { TxStatusNotice } from '@/queue/ui/TxStatusNotice';
import { useCreateDuelFromQueue } from '@/queue/useCreateDuelFromQueue';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import type { CommitRequired } from '@/ws/state/game-state';

const COMMIT_FIRED_PREFIX = 'cd-commit-fired';

function commitFiredKey(c: CommitRequired): string {
  return `${COMMIT_FIRED_PREFIX}:${c.opponent}:${c.expiresAt}`;
}

export function CommitRequiredCard({ commitRequired }: { commitRequired: CommitRequired }) {
  const { address } = useWallet();
  const createDuel = useCreateDuelFromQueue();
  const commitRemaining = useRemainingSeconds(commitRequired.expiresAt);

  const commitGameLabel = GAME_META[commitRequired.gameType]?.name ?? 'Juego';

  // Fire exactly once per pairing identity (S2/S6 — R1 enterprise-review #1823:
  // the fire must survive route remounts AND a second pairing replacing this
  // one in place, so a boolean ref keyed to the component instance is wrong on
  // both sides; sessionStorage stamps keyed opponent+expiresAt are the repo's
  // established pattern). An expired window never fires — the worker re-queues.
  // The stamp is written BEFORE create: the worker may replay this exact
  // pairing (sweeper re-pair), and a double commit prompt must be impossible.
  useEffect(() => {
    if (!address || commitRemaining <= 0) return;
    const key = commitFiredKey(commitRequired);
    if (sessionStorage.getItem(key) != null) return;
    sessionStorage.setItem(key, '1');
    createDuel.create({
      p1: address,
      p2: commitRequired.opponent,
      gameType: commitRequired.gameType,
      tierId: commitRequired.tier,
    });
  }, [address, commitRequired, commitRemaining, createDuel.create]);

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
            {truncateAddress(commitRequired.opponent)}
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
          It shows once the write has settled (not while signing/pending, not
          on failure) and the window is still open. */}
      {!createDuel.isBusy && createDuel.step !== 'failed' && commitRemaining > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <ClockIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
          <p className="text-[13px] text-text-secondary">Esperando confirmación del rival.</p>
        </div>
      )}
      {commitRemaining <= 0 && !createDuel.isBusy && (
        <p className="mt-3 text-center text-[13px] text-text-dimmed">
          Emparejamiento expirado. Volviendo a la cola…
        </p>
      )}

      {createDuel.isBusy && (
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
