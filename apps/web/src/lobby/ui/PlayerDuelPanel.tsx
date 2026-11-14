'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { CheckCircleIcon, WarningCircleIcon, XCircleIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { formatUnits, parseUnits } from 'viem';
import { MOCK_TIERS, type MockTier } from '@/lobby/data/lobby-types';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import type { IntentStep } from '../../duel-intent/machine';
import { useCancelIntent } from '../../duel-intent/useCancelIntent';
import { useOpenIntent } from '../../duel-intent/useOpenIntent';

// ── Props ──────────────────────────────────────────────────────────────────

interface PlayerDuelPanelProps {
  /** Game type the player selected (0=CoinFlip, 1=Dice, 2=HigherLower, 3=Chess, 4=Pong, 5=RPS). */
  gameType: number;
  /** Tier id the player selected (1..6). */
  tierId: number;
  /** Current step of the create-intent hook. */
  step: IntentStep;
  /** The intent ID — populated after successful creation. */
  intentId: bigint | undefined;
  /** The error message, or null. */
  error: string | null;
  /** The Comisión VRF in wei (for display). */
  vrfFee: bigint | undefined;
  /** Callback when the user clicks "Create Duel Intent". */
  onCreate: () => void;
  /** Whether the hook is mid-transaction (show spinner). */
  isBusy: boolean;
}

// ── Helpers ────────────────────────────────────────────────────────────────

/** Get the tier config by id. Falls back to tier 1. */
function getTier(tierId: number): MockTier {
  return MOCK_TIERS.find((t) => t.id === tierId) ?? MOCK_TIERS[0];
}

/** Whether the game is a skill game (no Comisión VRF needed on-chain). */
function isSkillGame(gameType: number): boolean {
  return gameType === 3 || gameType === 4; // CHESS, PONG
}

/** Format a USDC amount for display. */
function formatUsdc(amount: bigint | undefined): string {
  if (amount === undefined) return '—';
  return formatUnits(amount, 6);
}

// ── Countdown component ────────────────────────────────────────────────────

/**
 * Live countdown to the intent expiration.
 *
 * Updates every second. Falls back to "Expired" when at 0.
 */
function Countdown({ expiresAt }: { expiresAt: bigint }) {
  const [seconds, setSeconds] = useState(Number(expiresAt - BigInt(Math.floor(Date.now() / 1000))));

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setInterval(() => {
      setSeconds((prev) => {
        const next = prev - 1;
        return next > 0 ? next : 0;
      });
    }, 1_000);
    return () => clearInterval(id);
  }, [seconds]);

  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const display =
    minutes > 0
      ? `${minutes}:${secs.toString().padStart(2, '0')}`
      : `0:${secs.toString().padStart(2, '0')}`;

  return (
    <span className="font-mono text-[14px] tabular-nums" aria-live="polite">
      {display}
    </span>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

/**
 * Player-facing panel for creating a duel intent.
 *
 * Renders three states:
 *  1. **idle** — game type + tier already selected; shows entry + Comisión VRF + refund, then CTA.
 *  2. **waiting** — intent is on-chain, countdown ticking, cancel available.
 *  3. **expired / failed** — shows the outcome and a retry button.
 *
 * Mounted inside the lobby beside the existing search flow — does NOT replace it.
 */
export function PlayerDuelPanel({
  gameType,
  tierId,
  step,
  intentId,
  error,
  vrfFee,
  onCreate,
  isBusy,
}: PlayerDuelPanelProps) {
  const { address } = useWallet();
  const tier = getTier(tierId);
  const cancelIntent = useCancelIntent();
  const hasIntentId = intentId !== undefined && intentId > 0n;

  // Open-intent countdown (polls on-chain).
  const { info: openInfo } = useOpenIntent(hasIntentId ? intentId : undefined);

  // The entry amount in USDC units for display.
  const entryAmount = parseUnits(tier.amount, 6);

  // Refund on cancel/expire: chain returns 100% of entry to the player.
  // The 85% figure from economy.md refers to duel-expiration refunds after
  // the platform fee + bounty are deducted (engraving #A20-T3 note).
  // On intent cancel, the full entry is refunded.
  const fullRefund = formatUsdc(entryAmount);

  const skillGame = isSkillGame(gameType);
  // RON uses 18 decimals (like ETH on OP Stack).
  // Undefined means the read failed: show nothing rather than a guessed price.
  const vrfFeeRon = vrfFee === undefined ? null : formatUnits(vrfFee, 18);
  const gameLabel = GAME_META[gameType as GameType]?.name ?? 'Juego';

  // ── State: idle (create) ───────────────────────────────────────────────

  if (step === 'idle' && !hasIntentId) {
    return (
      <article
        className={cn(
          'w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-5 sm:p-6',
          'transition-colors duration-[var(--motion-interaction)]',
        )}
        aria-label="Crear intención de duelo"
      >
        <header className="flex items-center gap-2.5">
          <CheckCircleIcon size={20} weight="fill" className="text-accent" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-semibold text-foreground">
            Crear intención de duelo
          </h2>
        </header>

        {/* Game type badge */}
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
              {tier.amount} USDC
            </dd>
          </div>
          <div>
            <dt className="text-text-dimmed">Comisión VRF{skillGame ? ' (no hace falta)' : ''}</dt>
            <dd className="font-mono text-[15px] font-medium text-foreground">
              {skillGame ? '0 RON' : vrfFeeRon === null ? '—' : `${vrfFeeRon} RON`}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-text-dimmed">Reembolso si expira</dt>
            <dd className="font-mono text-[15px] font-medium text-accent">{fullRefund} USDC</dd>
          </div>
        </dl>

        {/* Error message */}
        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
          >
            <WarningCircleIcon
              size={16}
              weight="fill"
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {/* CTA */}
        <button
          type="button"
          onClick={onCreate}
          disabled={isBusy || !address}
          className={cn(
            'mt-4 flex w-full h-[48px] items-center justify-center gap-2 rounded-full',
            'bg-accent font-display text-[15px] font-semibold text-accent-foreground',
            'hover:bg-accent/90 active:scale-[0.98]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            'transition-[transform,background-color] duration-[var(--motion-interaction)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          aria-label="Crear intención de duelo"
        >
          {isBusy
            ? 'Firmando…'
            : `Crear intención de duelo${!address ? ' (conecta la wallet)' : ''}`}
        </button>

        {isBusy && (
          <p className="mt-2 text-center text-[12px] text-text-dimmed">
            Confirma la transacción en tu wallet…
          </p>
        )}
      </article>
    );
  }

  // ── State: waiting (open intent with countdown) ────────────────────────

  if (step === 'open' || hasIntentId) {
    const expiresAt = openInfo?.expiresAt ?? 0n;
    const secondsRemaining = openInfo?.secondsRemaining ?? 0;
    const open = openInfo?.open ?? false;

    return (
      <article
        className={cn(
          'w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-5 sm:p-6',
          open ? 'border-accent/40' : 'border-amber-500/40',
          'transition-colors duration-[var(--motion-interaction)]',
        )}
        aria-label={open ? 'Intent de duelo en espera' : 'Intent de duelo expirado'}
      >
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                'size-3 rounded-full',
                open ? 'bg-accent animate-pulse' : 'bg-amber-500',
              )}
              aria-hidden="true"
            />
            <h2 className="font-display text-[16px] font-semibold text-foreground">
              {open ? 'Esperando rival…' : 'Intent expirado'}
            </h2>
          </div>

          {open && secondsRemaining > 0 && <Countdown expiresAt={expiresAt} />}
        </header>

        {/* Game + tier */}
        <div className="mt-2 flex items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 font-display text-[12px] text-text-secondary">
            {gameLabel} · Tier {tierId}
          </span>
          {openInfo && (
            <span className="font-mono text-[12px] text-text-dimmed">
              ID #{openInfo.intentId.toString()}
            </span>
          )}
        </div>

        {/* Cancel button (only for the owner, only when open) */}
        {open && (
          <button
            type="button"
            onClick={() => {
              if (intentId) cancelIntent.cancel(intentId);
            }}
            disabled={cancelIntent.isPending}
            className={cn(
              'mt-3 flex w-full h-[44px] items-center justify-center gap-2 rounded-full text-sm font-medium',
              'border border-border bg-transparent text-text-secondary',
              'hover:bg-surface-elevated hover:text-foreground',
              'active:scale-[0.98] transition-[transform,background-color,color]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
              'disabled:cursor-not-allowed disabled:opacity-50',
            )}
            aria-label="Cancelar intención de duelo"
          >
            <XCircleIcon size={16} weight="light" aria-hidden="true" />
            {cancelIntent.isPending ? 'Cancelando…' : 'Cancelar intención'}
          </button>
        )}
      </article>
    );
  }

  // ── State: failed (with retry) ─────────────────────────────────────────

  return (
    <article
      className={cn(
        'w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-5 sm:p-6',
        'border-red-500/30',
      )}
      aria-label="La intención de duelo falló"
    >
      <header className="flex items-center gap-2.5">
        <XCircleIcon size={20} weight="fill" className="text-red-400" aria-hidden="true" />
        <h2 className="font-display text-[16px] font-semibold text-foreground">
          La transacción falló
        </h2>
      </header>

      {error && (
        <p className="mt-2 text-[13px] text-text-secondary" role="status">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={onCreate}
        disabled={isBusy}
        className={cn(
          'mt-3 flex w-full h-[44px] items-center justify-center gap-2 rounded-full',
          'bg-accent/10 font-display text-[14px] font-medium text-accent',
          'hover:bg-accent/20 active:scale-[0.98]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
          'transition-[transform,background-color] duration-[var(--motion-interaction)]',
          'disabled:cursor-not-allowed disabled:opacity-50',
        )}
        aria-label="Intentar de nuevo"
      >
        Intentar de nuevo
      </button>
    </article>
  );
}
