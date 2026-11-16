'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, ClockIcon, InfoIcon, XCircleIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { formatUnits } from 'viem';
import { useEnterQueue } from '@/queue/useEnterQueue';
import { useLeaveQueue, useRenewEntry } from '@/queue/useLeaveQueue';
import { useQueueEntry } from '@/queue/useQueueEntry';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import type { CommitRequired } from '@/ws/state/game-state';
import { useCreateDuelFromQueue } from '../useCreateDuelFromQueue';

// ── Props ──────────────────────────────────────────────────────────────────

interface QueueSectionProps {
  /** Game type already selected in the lobby (0=CoinFlip, 1=Dice, …). */
  gameType: number;
  /** Tier id already selected in the lobby. */
  tierId: number;
  /** The VRF fee in wei — read by the parent, forwarded here for display. */
  vrfFee: bigint | undefined;
  /** Commit required from matchmaking (set by WS, cleared by match:found). */
  commitRequired: CommitRequired | null;
  /** Callback to cancel search and go back to idle. */
  onBack?: () => void;
}

// ── Countdown ──────────────────────────────────────────────────────────────

function Countdown({ expiresAt }: { expiresAt: bigint }) {
  const [seconds, setSeconds] = useState(
    Math.max(0, Number(expiresAt - BigInt(Math.floor(Date.now() / 1000)))),
  );

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setInterval(() => {
      setSeconds((prev) => Math.max(0, prev - 1));
    }, 1_000);
    return () => clearInterval(id);
  }, [seconds]);

  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <span className="font-mono text-[14px] tabular-nums" aria-live="polite">
      {minutes}:{secs.toString().padStart(2, '0')}
    </span>
  );
}

function CommitCountdown({ expiresAt }: { expiresAt: number }) {
  const [remaining, setRemaining] = useState(
    Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
  );

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining((prev) => Math.max(0, prev - 1));
    }, 1_000);
    return () => clearInterval(id);
  }, [remaining]);

  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;

  return (
    <span className="font-mono text-[14px] tabular-nums text-accent" aria-live="polite">
      {minutes}:{secs.toString().padStart(2, '0')}
    </span>
  );
}

// ── Helper ─────────────────────────────────────────────────────────────────

function truncateAddress(address: `0x${string}`): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// ── Component ──────────────────────────────────────────────────────────────

/**
 * Queue entry UI — replaces the old DuelIntentSection.
 *
 * States:
 *  - **idle**: Enter CTA (game/tier already selected by the player).
 *  - **waiting**: Queue entry confirmed — countdown + leave + renew buttons.
 *  - **commit_required**: WS says paired — "Crear duelo" CTA.
 *  - **creating**: TX pending/confirming.
 *  - **error**: Mapped error message with retry.
 */
export function QueueSection({
  gameType,
  tierId,
  vrfFee,
  commitRequired,
  onBack,
}: QueueSectionProps) {
  const { address, isConnected } = useWallet();
  const enterQueue = useEnterQueue();
  const leaveQueue = useLeaveQueue();
  const renewEntry = useRenewEntry();
  const createDuel = useCreateDuelFromQueue();
  const { entry, isLoading: entryLoading } = useQueueEntry();

  // commitRequired is passed from the WS context by the parent.

  // Determine the display game label.
  const gameLabel = GAME_META[gameType as GameType]?.name ?? 'Juego';

  // ── State: committing a duel (from match:commit_required) ──────────────

  if (commitRequired && commitRequired.opponent !== address?.toLowerCase()) {
    // Only show the create CTA when the player is the one expected to create,
    // or when they are the joiner (either may sign). We track which side the
    // player is on from the WS payload.
  }

  // Determine if we are in the "create duel" flow.
  const isCreating = createDuel.step === 'signing' || createDuel.step === 'pending';

  if (commitRequired) {
    // Determine role from WS — the WS sends match:commit_required with role.
    // We don't have role in the game-state, so we use the presence of
    // commitRequired: either player may create. The contract enforces that
    // only the first succeeds; the second reverts with NotReady.

    const canCreate = address != null;

    return (
      <section
        className="flex w-full flex-col gap-6 lg:w-[520px] lg:shrink-0"
        aria-label="Emparejamiento"
      >
        <article
          className={cn(
            'w-full rounded-3xl border border-accent/40 bg-surface-elevated/50 p-5 sm:p-6',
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
              <dd className="font-medium text-foreground">{gameLabel}</dd>
            </div>
            <div>
              <dt className="text-text-dimmed">Tier</dt>
              <dd className="font-medium text-foreground">{tierId}</dd>
            </div>
          </dl>

          {/* Countdown to expiry */}
          <div className="mt-2 flex items-center gap-2">
            <ClockIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
            <p className="text-[13px] text-text-secondary">
              Tiempo restante: <CommitCountdown expiresAt={commitRequired.expiresAt} />
            </p>
          </div>

          {/* Error */}
          {createDuel.error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
            >
              <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{createDuel.error}</span>
            </div>
          )}

          {/* CTA — Create duel */}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                if (address == null || commitRequired == null) return;
                createDuel.create({
                  p1: address as `0x${string}`,
                  p2: commitRequired.opponent as `0x${string}`,
                  gameType: commitRequired.gameType,
                  tierId: commitRequired.tier,
                });
              }}
              disabled={isCreating}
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

          {/* Back button */}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mt-2 text-[13px] text-text-dimmed underline-offset-2 hover:text-foreground hover:underline"
            >
              Volver al lobby
            </button>
          )}
        </article>
      </section>
    );
  }

  // ── State: waiting in queue (entry confirmed) ──────────────────────────

  if (entry?.active && !isCreating) {
    const skillGame = gameType === 3 || gameType === 4;
    const remaining = entry.secondsRemaining;
    const showRenew = remaining < 120 && remaining > 0; // < 2 min
    const isRenewing = renewEntry.step === 'signing' || renewEntry.step === 'pending';
    const isLeaving = leaveQueue.step === 'signing' || leaveQueue.step === 'pending';

    return (
      <section
        className="flex w-full flex-col gap-6 lg:w-[520px] lg:shrink-0"
        aria-label="En la cola"
      >
        <article
          className={cn(
            'w-full rounded-3xl border border-accent/40 bg-surface-elevated/50 p-5 sm:p-6',
            'transition-colors duration-[var(--motion-interaction)]',
          )}
          aria-label="Esperando rival…"
        >
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="size-3 rounded-full bg-accent animate-pulse" aria-hidden="true" />
              <h2 className="font-display text-[16px] font-semibold text-foreground">
                Esperando rival…
              </h2>
            </div>
            <Countdown expiresAt={entry.expiresAt} />
          </header>

          {/* Game + tier */}
          <div className="mt-2 flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 font-display text-[12px] text-text-secondary">
              {gameLabel} · Tier {tierId}
            </span>
          </div>

          {/* Entry amount */}
          <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">
            <div>
              <dt className="text-text-dimmed">Entrada</dt>
              <dd className="font-mono text-[15px] font-medium text-foreground">
                {formatUnits(entry.amount, 6)} USDC
              </dd>
            </div>
            <div>
              <dt className="text-text-dimmed">
                Comisión VRF{skillGame ? ' (no hace falta)' : ''}
              </dt>
              <dd className="font-mono text-[15px] font-medium text-foreground">
                {skillGame ? '0 RON' : vrfFee == null ? '—' : `${formatUnits(vrfFee, 18)} RON`}
              </dd>
            </div>
          </dl>

          {/* Error */}
          {leaveQueue.error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
            >
              <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{leaveQueue.error}</span>
            </div>
          )}
          {renewEntry.error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
            >
              <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{renewEntry.error}</span>
            </div>
          )}

          {/* Buttons */}
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void leaveQueue.execute()}
              disabled={isLeaving}
              className={cn(
                'flex w-full h-[44px] items-center justify-center gap-2 rounded-full text-sm font-medium',
                'border border-border bg-transparent text-text-secondary',
                'hover:bg-surface-elevated hover:text-foreground',
                'active:scale-[0.98] transition-[transform,background-color,color]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
              aria-label="Salir de la cola"
            >
              <XCircleIcon size={16} weight="light" aria-hidden="true" />
              {isLeaving ? 'Saliendo…' : 'Salir de la cola'}
            </button>

            {showRenew && (
              <button
                type="button"
                onClick={() => void renewEntry.execute()}
                disabled={isRenewing}
                className={cn(
                  'flex w-full h-[44px] items-center justify-center gap-2 rounded-full text-sm font-medium',
                  'border border-accent/50 bg-accent/10 text-accent',
                  'hover:bg-accent/20 active:scale-[0.98]',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
                  'disabled:cursor-not-allowed disabled:opacity-50',
                )}
                aria-label="Renovar entrada"
              >
                <ClockIcon size={16} weight="light" aria-hidden="true" />
                {isRenewing ? 'Renovando…' : 'Renovar entrada'}
              </button>
            )}
          </div>
        </article>
      </section>
    );
  }

  // ── State: idle (enter queue CTA) ──────────────────────────────────────

  return (
    <section
      className="flex w-full flex-col gap-6 lg:w-[520px] lg:shrink-0"
      aria-label="Cola de emparejamiento"
    >
      <article
        className={cn(
          'w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-5 sm:p-6',
          'transition-colors duration-[var(--motion-interaction)]',
        )}
        aria-label="Entrar en la cola"
      >
        <header className="flex items-center gap-2.5">
          <CheckCircleIcon size={20} weight="fill" className="text-accent" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-semibold text-foreground">
            Entrar en la cola
          </h2>
        </header>

        {/* Game + tier badges */}
        <div className="mt-3 flex items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-accent/10 px-3 py-1 font-display text-[12px] font-medium text-accent">
            {gameLabel}
          </span>
          <span className="inline-flex items-center rounded-full bg-surface-subtle px-3 py-1 font-display text-[12px] font-medium text-text-secondary">
            Tier {tierId}
          </span>
        </div>

        {/* Cost breakdown */}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">
          <div>
            <dt className="text-text-dimmed">Entrada</dt>
            <dd className="font-mono text-[15px] font-medium text-foreground">
              {/* Tier amount is a string — use as-is for display */}— USDC
            </dd>
          </div>
          <div>
            <dt className="text-text-dimmed">
              Comisión VRF{gameType === 3 || gameType === 4 ? ' (no hace falta)' : ''}
            </dt>
            <dd className="font-mono text-[15px] font-medium text-foreground">
              {gameType === 3 || gameType === 4
                ? '0 RON'
                : vrfFee == null
                  ? '—'
                  : `${formatUnits(vrfFee, 18)} RON`}
            </dd>
          </div>
        </dl>

        {/* Error */}
        {enterQueue.error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
          >
            <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{enterQueue.error}</span>
          </div>
        )}

        {/* CTA */}
        {isConnected ? (
          <button
            type="button"
            onClick={() => void enterQueue.enter(gameType, tierId)}
            disabled={enterQueue.isBusy || entryLoading}
            className={cn(
              'mt-4 flex w-full h-[48px] items-center justify-center gap-2 rounded-full',
              'bg-accent font-display text-[15px] font-semibold text-accent-foreground',
              'hover:bg-accent/90 active:scale-[0.98]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              'transition-[transform,background-color] duration-[var(--motion-interaction)]',
              'disabled:cursor-not-allowed disabled:opacity-50',
            )}
            aria-label="Entrar en la cola"
          >
            {enterQueue.isBusy ? 'Entrando…' : 'Entrar en la cola'}
          </button>
        ) : (
          <p className="mt-2 text-center text-[13px] text-text-dimmed">
            Conecta tu billetera para entrar en la cola.
          </p>
        )}

        {enterQueue.isBusy && (
          <p className="mt-2 text-center text-[12px] text-text-dimmed">
            Confirma la transacción en tu billetera…
          </p>
        )}

        {/* Back to lobby — only if explicitly offered */}
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-2 text-[13px] text-text-dimmed underline-offset-2 hover:text-foreground hover:underline"
          >
            Volver al lobby
          </button>
        )}
      </article>
    </section>
  );
}
