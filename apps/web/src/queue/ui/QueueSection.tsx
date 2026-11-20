'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { VAULT_READ_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, ClockIcon, XCircleIcon } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { formatUnits } from 'viem';
import { useReadContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { isSkillGame } from '@/queue/skill-classification';
import { useEnterQueue } from '@/queue/useEnterQueue';
import { useLeaveQueue, useRenewEntry } from '@/queue/useLeaveQueue';
import { useQueueEntry } from '@/queue/useQueueEntry';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import type { CommitRequired } from '@/ws/state/game-state';
import { useCreateDuelFromQueue } from '../useCreateDuelFromQueue';
import { CommitCountdown, Countdown, truncateAddress, useRemainingSeconds } from './QueueCountdown';
import { QueueIdleCard, TxStatusNotice } from './QueueIdleCard';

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
  // Commit-window countdown for the create-duel CTA: at 0 the pending proposal
  // is expired and a click would only buy a revert.
  const commitRemaining = useRemainingSeconds(commitRequired?.expiresAt ?? 0);

  // A 'sent' latch survives the whole session (zero consumer called reset):
  // after a receipt timeout the player stays locked out of the CTA while the
  // sweeper keeps re-pairing them. A NEW pairing (different opponent, or a
  // fresh local deadline when the opponent repeats within a second) is the
  // moment to clear it — the old hash belongs to the previous pairing's
  // window. Mid-creation (signing/pending) and 'failed' are left alone: the
  // player is acting on, or can retry, the current pairing.
  const pairingKeyRef = useRef<string | null>(
    commitRequired ? `${commitRequired.opponent}:${commitRequired.expiresAt}` : null,
  );
  useEffect(() => {
    const key = commitRequired ? `${commitRequired.opponent}:${commitRequired.expiresAt}` : null;
    if (key === pairingKeyRef.current) return;
    pairingKeyRef.current = key;
    if (createDuel.step === 'sent' && key !== null) {
      createDuel.reset();
    }
  }, [commitRequired, createDuel]);

  // Determine the display game label.
  const gameLabel = GAME_META[gameType as GameType]?.name ?? 'Juego';

  // The entry amount is the tier's on-chain stake — read from the tier table,
  // not the mock lobby data: the idle card is the confirmation for locking it.
  const { data: tierData } = useReadContract({
    address: VAULT_ADDRESS,
    abi: VAULT_READ_FRAGMENTS,
    functionName: 'tiers',
    args: [tierId],
    chainId: CHAIN_ID,
    query: {
      enabled: Boolean(VAULT_ADDRESS),
      staleTime: 60_000,
      refetchOnWindowFocus: 'always',
      retry: 2,
    },
  });
  const tierAmount = tierData ? tierData[0] : undefined;

  // ── State: committing a duel (from match:commit_required) ──────────────

  const isCreating = createDuel.step === 'signing' || createDuel.step === 'pending';

  if (commitRequired) {
    // Determine role from WS — the WS sends match:commit_required with role.
    // We don't have role in the game-state, so we use the presence of
    // commitRequired: either player may create. The contract enforces that
    // only the first succeeds; the second reverts with NotReady.

    const canCreate = address != null;
    // Paint the match, not the lobby selection: create() sends
    // commitRequired.gameType/.tier, which differ if the player re-selected
    // while paired.
    const commitGameLabel = GAME_META[commitRequired.gameType as GameType]?.name ?? 'Juego';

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

          {/* Error / tx-sent notice — a "sent" write is not a failure: it
              offers no retry and links the real hash on the explorer. */}
          <TxStatusNotice
            step={createDuel.step}
            error={createDuel.error}
            txHash={createDuel.txHash}
          />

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
              // Disabled while a write is in flight, once the commit window
              // has expired, or after an outcome-unknown "sent": in those
              // states a retry either reverts (NotReady) or would double-sign.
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
    const skillGame = isSkillGame(gameType);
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

          {/* Error / tx-sent notices */}
          <TxStatusNotice
            step={leaveQueue.step}
            error={leaveQueue.error}
            txHash={leaveQueue.txHash}
          />
          <TxStatusNotice
            step={renewEntry.step}
            error={renewEntry.error}
            txHash={renewEntry.txHash}
          />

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
    <QueueIdleCard
      gameType={gameType}
      tierId={tierId}
      vrfFee={vrfFee}
      isConnected={isConnected}
      entryLoading={entryLoading}
      tierAmount={tierAmount}
      enterQueue={enterQueue}
      onBack={onBack}
    />
  );
}
