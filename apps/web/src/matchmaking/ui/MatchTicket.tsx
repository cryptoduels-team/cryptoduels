'use client';

import type { ReactNode } from 'react';

/**
 * Match ticket — the receipt-shaped card from the master design (frame 03,
 * "Ticket"): who won the draw, what the game is, what the pot holds and what
 * the winner takes.
 *
 * Rule it keeps (design/HANDOFF-v2.md §6.7): every figure is passed in and
 * rendered as given. The component computes nothing, so it cannot invent a
 * pot, a fee or a prize - the caller owns those numbers and their rounding.
 * A figure the caller cannot vouch for is simply not passed.
 */

interface MatchTicketProps {
  /** Game name, e.g. "Dados". */
  gameName: string;
  /** One-line rule, e.g. "La tirada mayor gana". */
  rule?: string;
  /** Stake chip, e.g. "$5". */
  stakeLabel?: string;
  /** Pot held in escrow, e.g. "10,00 USDC". */
  potLabel?: string;
  /** What the winner receives, e.g. "9,60 USDC". */
  prizeLabel?: string;
  /** On-chain reference for the duel, when it exists. */
  txLabel?: string;
  /** The players row. */
  children?: ReactNode;
}

export function MatchTicket({
  gameName,
  rule,
  stakeLabel,
  potLabel,
  prizeLabel,
  txLabel,
  children,
}: MatchTicketProps) {
  return (
    <section
      aria-label="Ticket del duelo"
      className="flex w-[700px] max-w-full flex-col overflow-hidden rounded-2xl bg-background-surface"
    >
      <header className="flex items-center justify-between gap-4 px-[22px] py-[14px]">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
            {gameName}
          </span>
          {rule && <span className="font-body text-[10.5px] text-text-muted">{rule}</span>}
        </div>
        {stakeLabel && (
          <span className="flex h-6 items-center rounded-full bg-white/[0.04] px-2 font-display text-[9.5px] font-medium text-foreground">
            {stakeLabel}
          </span>
        )}
      </header>

      {children && <div className="px-[26px] py-4">{children}</div>}

      {(potLabel || prizeLabel || txLabel) && (
        <footer className="flex flex-wrap items-center gap-6 bg-background/60 px-[22px] py-[14px]">
          {potLabel && <Figure label="Bote en escrow" value={potLabel} />}
          {prizeLabel && <Figure label="Ganador recibe" value={prizeLabel} />}
          {txLabel && <Figure label="Tx" value={txLabel} />}
        </footer>
      )}
    </section>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
        {label}
      </span>
      <span className="font-mono text-[11px] text-text-secondary">{value}</span>
    </div>
  );
}
