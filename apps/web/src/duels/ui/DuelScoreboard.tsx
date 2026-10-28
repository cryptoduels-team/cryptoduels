'use client';

import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

/**
 * Duel scoreboard — the horizontal bar from the master design (frame 04).
 *
 * Geometry follows the frame: 18/26 padding on the bar, a 44 px avatar with
 * the player's initials, the name at 14 px, the address at 9.5 px, and the
 * centre block carrying the game and tier, the timer at 34 px and the pot
 * note at 9 px.
 *
 * Rule about the timer: the design shows a running clock, and this component
 * renders one only when a real countdown exists. A clock counting down from a
 * number we made up would be a lie told in the most prominent position of the
 * screen, so without a deadline the slot is simply absent.
 */

/** Truncated address the way the design shows it: 0x7f3a…a91c. */
export function shortAddress(address: string): string {
  if (!address.startsWith('0x') || address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** The initials the design shows in the 44 px avatar. */
function initials(address: string): string {
  const name = address.startsWith('0x') ? address.slice(2, 4) : address.slice(0, 2);
  return name.toUpperCase();
}

/** Seconds remaining as mm:ss, the way the design shows it. */
function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

interface DuelScoreboardProps {
  playerAddress: string;
  opponentAddress: string;
  /** Display name of the player, e.g. "kaito.ron". Falls back to the address. */
  playerName?: string;
  opponentName?: string;
  /** Game and tier line, e.g. "DADOS · TIER $5". */
  gameLabel: string;
  /**
   * Pot line, e.g. "Bote 10,00 USDC en escrow". A node because the amount
   * itself should go through the USDCAmount primitive, which owns the rule
   * about when the asset colour may be used.
   */
  potLabel: ReactNode;
  /** Seconds left, when a real deadline exists. */
  secondsLeft?: number;
  /** Short label next to the clock, e.g. "VRF". */
  clockLabel?: string;
}

export function DuelScoreboard({
  playerAddress,
  opponentAddress,
  playerName,
  opponentName,
  gameLabel,
  potLabel,
  secondsLeft,
  clockLabel,
}: DuelScoreboardProps) {
  return (
    <div className="flex w-full flex-col items-stretch gap-6 rounded-2xl bg-background-surface px-[26px] py-[18px] lg:flex-row lg:items-center lg:justify-between">
      <Player side="left" address={playerAddress} name={playerName} />

      <div className="flex flex-col items-center gap-1">
        <span className="font-display text-[9.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
          {gameLabel}
        </span>
        {secondsLeft !== undefined && (
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[34px] font-semibold leading-none text-foreground tabular-nums">
              {formatClock(secondsLeft)}
            </span>
            {clockLabel && (
              // The design colours this label with the USDC blue, but that
              // colour is the asset identity: the repo only allows it on
              // surfaces that show a balance. The ember accent carries
              // "happening now" without spreading the brand blue.
              <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-accent">
                {clockLabel}
              </span>
            )}
          </div>
        )}
        <span className="font-body text-[9px] text-text-muted">{potLabel}</span>
      </div>

      <Player side="right" address={opponentAddress} name={opponentName} />
    </div>
  );
}

function Player({
  side,
  address,
  name,
}: {
  side: 'left' | 'right';
  address: string;
  name?: string;
}) {
  const avatar = (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-background-avatar font-display text-[13px] font-semibold text-foreground"
    >
      {initials(address)}
    </span>
  );

  const identity = (
    <div className="flex flex-col gap-[3px]">
      <span className="font-display text-[14px] font-medium text-foreground">
        {name ?? shortAddress(address)}
      </span>
      {name && (
        <span className="font-mono text-[9.5px] text-text-muted">{shortAddress(address)}</span>
      )}
    </div>
  );

  return (
    <div
      className={cn(
        'flex flex-1 items-center gap-3',
        side === 'right' ? 'flex-row-reverse text-right lg:justify-end' : 'text-left',
      )}
    >
      {avatar}
      {identity}
    </div>
  );
}
