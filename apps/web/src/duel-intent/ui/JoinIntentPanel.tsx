'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { InfoIcon } from '@phosphor-icons/react';
import { formatUnits } from 'viem';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/WalletContext';
import { isSkillGameFromSnapshot } from '../skill-classification';

// ── Types ──────────────────────────────────────────────────────────────────

export interface JoinIntentInfo {
  /** The intent's player1 address. */
  player1: `0x${string}`;
  /** Entry amount in USDC units (6 decimals). */
  amount: bigint;
  /** Expiration timestamp. */
  expiresAt: bigint;
  /** Tier id. */
  tier: number;
  /** Game type. */
  gameType: number;
  /** Whether the intent is still open. */
  open: boolean;
  /**
   * Frozen skill/chance classification: 0 = not recorded (legacy), 1 = chance,
   * 2 = skill. Missing on intents created before the field existed.
   */
  skillAtCreation?: number;
}

interface JoinIntentPanelProps {
  /** Pre-read intent data. */
  intent: JoinIntentInfo;
  /** The intent ID for display. */
  intentId: bigint;
  /** VRF fee in wei (for display). */
  vrfFee: bigint | undefined;
  /** Human-readable error, or null. */
  error: string | null;
  /** Whether the hook is busy (mid-transaction). */
  isBusy: boolean;
  /** Callback when the user clicks "Unirse al duelo". */
  onJoin: () => void;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function isSkillGame(skillAtCreation: number, gameType: number): boolean {
  return isSkillGameFromSnapshot(skillAtCreation, gameType);
}

function formatUsdc(amount: bigint): string {
  return formatUnits(amount, 6);
}

function truncateAddress(address: `0x${string}`): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// ── Component ──────────────────────────────────────────────────────────────

/**
 * Presentational panel for joining a duel intent.
 *
 * Renders either:
 *  1. **Form** — shows intent details + "Unirse al duelo" CTA.
 *  2. **Failed** — shows the error from a reverted transaction.
 *
 * The parent (`DuelIntentSection`) handles pre-conditions
 * (not open, expired, own intent) before this panel is ever rendered.
 */
export function JoinIntentPanel({
  intent,
  intentId,
  vrfFee,
  error,
  isBusy,
  onJoin,
}: JoinIntentPanelProps) {
  const { address } = useWallet();
  const skillGame = isSkillGame(intent.skillAtCreation ?? 0, intent.gameType);
  const gameLabel = GAME_META[intent.gameType as GameType]?.name ?? 'Juego';
  const vrfFeeRon = vrfFee === undefined ? null : formatUnits(vrfFee, 18);

  return (
    <article
      className={cn(
        'w-full rounded-3xl border border-border/50 bg-surface-elevated/50 p-5 sm:p-6',
        'transition-colors duration-[var(--motion-interaction)]',
      )}
      aria-label={`Unirse al intent de duelo #${intentId}`}
    >
      <header className="flex items-center gap-2.5">
        <InfoIcon size={20} weight="fill" className="text-accent" aria-hidden="true" />
        <h2 className="font-display text-[16px] font-semibold text-foreground">
          Unirse al duelo #{intentId}
        </h2>
      </header>

      {/* Intent details */}
      <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-3">
        <div>
          <dt className="text-text-dimmed">Juego</dt>
          <dd className="font-medium text-foreground">{gameLabel}</dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Tier</dt>
          <dd className="font-medium text-foreground">{intent.tier}</dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Creador</dt>
          <dd className="font-mono text-[13px] text-foreground">
            {address && address.toLowerCase() === intent.player1.toLowerCase()
              ? '—'
              : truncateAddress(intent.player1)}
          </dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Entrada</dt>
          <dd className="font-mono text-[15px] font-medium text-foreground">
            {formatUsdc(intent.amount)} USDC
          </dd>
        </div>
        <div>
          <dt className="text-text-dimmed">Comisión VRF{skillGame ? ' (no hace falta)' : ''}</dt>
          <dd className="font-mono text-[15px] font-medium text-foreground">
            {skillGame ? '0 RON' : vrfFeeRon === null ? '—' : `${vrfFeeRon} RON`}
          </dd>
        </div>
      </dl>

      {/* Error message */}
      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[13px] text-red-400"
        >
          <InfoIcon size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* CTA — hidden if the connected player is the owner */}
      {address && address.toLowerCase() !== intent.player1.toLowerCase() && (
        <button
          type="button"
          onClick={onJoin}
          disabled={isBusy}
          className={cn(
            'mt-4 flex w-full h-[48px] items-center justify-center gap-2 rounded-full',
            'bg-accent font-display text-[15px] font-semibold text-accent-foreground',
            'hover:bg-accent/90 active:scale-[0.98]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            'transition-[transform,background-color] duration-[var(--motion-interaction)]',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          aria-label="Unirse al duelo"
        >
          {isBusy ? 'Uniendo…' : 'Unirse al duelo'}
        </button>
      )}

      {isBusy && (
        <p className="mt-2 text-center text-[12px] text-text-dimmed">
          Confirma la transacción en tu billetera…
        </p>
      )}
    </article>
  );
}
