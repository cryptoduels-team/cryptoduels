/**
 * CommitRequiredCard — the commit CTA wherever the player is (T-U1,
 * odd/tasks/commit-required-ux.md S1/S2).
 *
 * The commit step used to live only in the lobby `QueueSection`; a player
 * waiting on /matchmaking never saw the "Crear duelo" CTA when
 * `match:commit_required` arrived. This card extracts that exact commit UI
 * (opponent, game/tier, countdown, CTA, tx-status notice) so both pages can
 * render it. The signing path is the SAME hook (`useCreateDuelFromQueue`) —
 * there is exactly one commit implementation in the codebase.
 *
 * The 'sent' latch semantics (clear on a NEW pairing) live in QueueSection
 * because they are tied to its pairing-key ref; this card keeps the simpler
 * contract: render what the reducer holds, let the countdown gate the CTA.
 */

'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, ClockIcon } from '@phosphor-icons/react';
import { CommitCountdown, truncateAddress, useRemainingSeconds } from '@/queue/ui/QueueCountdown';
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

      {/* Countdown to expiry */}
      <div className="mt-2 flex items-center gap-2">
        <ClockIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
        <p className="text-[13px] text-text-secondary">
          Tiempo restante:
          <CommitCountdown remainingSeconds={commitRemaining} />
        </p>
      </div>

      <TxStatusNotice step={createDuel.step} error={createDuel.error} txHash={createDuel.txHash} />

      {/* CTA — Create duel. Same args as QueueSection: p1 = self,
          p2 = the paired opponent; first-creator-wins on-chain. */}
      {canCreate && (
        <button
          type="button"
          onClick={() => {
            if (address == null) return;
            createDuel.create({
              p1: address as `0x${string}`,
              p2: commitRequired.opponent as `0x${string}`,
              gameType: commitRequired.gameType,
              tierId: commitRequired.tier,
            });
          }}
          disabled={isCreating || commitRemaining <= 0 || !createDuel.canRetry}
          className={cn(
            'mt-4 flex w-full h-[48px] items-center justify-center gap-2 rounded-full',
            'bg-accent font-display text-[15px] font-semibold text-accent-foreground',
            'hover:bg-accent/90 active:scale-[0.98]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            'transition-[transform,background-color] duration-[var(--motion-interaction)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          aria-label="Crear duelo"
        >
          {isCreating ? 'Creando…' : 'Crear duelo'}
        </button>
      )}

      {isCreating && (
        <p className="mt-2 text-center text-[12px] text-text-dimmed">
          Confirma la transacción en tu billetera…
        </p>
      )}
    </article>
  );
}
