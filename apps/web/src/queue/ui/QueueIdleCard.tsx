'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, InfoIcon } from '@phosphor-icons/react';
import { formatUnits } from 'viem';
import { CHAIN_ID } from '@/contracts/addresses';
import { isSkillGame } from '@/queue/skill-classification';
import { cn } from '@/shared/lib/cn';
import { explorerTxUrl } from '@/shared/lib/explorer';
import type { useEnterQueue } from '../useEnterQueue';

/**
 * The honest outcome of a queue write that left the wallet but whose
 * confirmation could not be verified: the message plus an explorer link to
 * the real hash, and no retry offer (a retry reverts if it confirmed).
 */
export function TxSentNotice({
  message,
  txHash,
}: {
  readonly message: string | null;
  readonly txHash: `0x${string}` | undefined;
}) {
  const txUrl = txHash !== undefined ? explorerTxUrl(CHAIN_ID, txHash) : undefined;

  return (
    <div
      role="status"
      className="mt-3 flex items-start gap-2 rounded-xl border border-accent/30 bg-accent/10 p-3 text-[13px] text-accent"
    >
      <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        {message}
        {txUrl !== undefined && (
          <>
            {' '}
            <a
              href={txUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              Ver transacción
            </a>
          </>
        )}
      </span>
    </div>
  );
}

/** The step machine shared by the queue writes and the create-duel flow. */
type WriteStep = 'idle' | 'signing' | 'pending' | 'failed' | 'sent';

/**
 * The one sent/failed notice block shared by every queue-write site: a "sent"
 * write is not a failure (it links the real hash and offers no retry), a
 * failure shows the mapped error. Pure extraction of the identical
 * conditional at the four call sites — the rendered output is unchanged.
 */
export function TxStatusNotice({
  step,
  error,
  txHash,
}: {
  readonly step: WriteStep;
  readonly error: string | null;
  readonly txHash: `0x${string}` | undefined;
}) {
  if (step === 'sent') {
    return <TxSentNotice message={error} txHash={txHash} />;
  }
  if (error) {
    const txUrl = txHash !== undefined ? explorerTxUrl(CHAIN_ID, txHash) : undefined;
    return (
      <div
        role="alert"
        className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
      >
        <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          {error}
          {txUrl !== undefined && (
            <>
              {' '}
              <a
                href={txUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                Ver transacción
              </a>
            </>
          )}
        </span>
      </div>
    );
  }
  return null;
}

/**
 * Idle card of the queue entry — the "Entrar en la cola" CTA.
 *
 * Extracted from QueueSection.tsx to stay under the 400-line file cap (GGA
 * F3-G7). Pure display plus one button handler; the enter hook is passed in so
 * the parent owns the transaction state.
 */
export interface QueueIdleCardProps {
  readonly gameType: number;
  readonly tierId: number;
  readonly vrfFee: bigint | undefined;
  readonly isConnected: boolean;
  readonly entryLoading: boolean;
  /**
   * The tier's on-chain stake (USDC units, 6 decimals), read by the parent.
   * `undefined` while the read has not resolved: the card shows a placeholder
   * rather than a mock number at the moment the player is about to lock funds.
   */
  readonly tierAmount: bigint | undefined;
  readonly enterQueue: ReturnType<typeof useEnterQueue>;
  readonly onBack?: () => void;
}

export function QueueIdleCard({
  gameType,
  tierId,
  vrfFee,
  isConnected,
  entryLoading,
  tierAmount,
  enterQueue,
  onBack,
}: QueueIdleCardProps) {
  const gameLabel = GAME_META[gameType as GameType]?.name ?? 'Juego';
  const skillGame = isSkillGame(gameType);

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
              {tierAmount != null ? `${formatUnits(tierAmount, 6)} USDC` : '— USDC'}
            </dd>
          </div>
          <div>
            <dt className="text-text-dimmed">Comisión VRF{skillGame ? ' (no hace falta)' : ''}</dt>
            <dd className="font-mono text-[15px] font-medium text-foreground">
              {skillGame ? '0 RON' : vrfFee == null ? '—' : `${formatUnits(vrfFee, 18)} RON`}
            </dd>
          </div>
        </dl>

        {/* Error / tx-sent notice */}
        <TxStatusNotice
          step={enterQueue.step}
          error={enterQueue.error}
          txHash={enterQueue.txHash}
        />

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
