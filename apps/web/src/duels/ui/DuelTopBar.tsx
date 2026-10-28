'use client';

import { SwordIcon } from '@phosphor-icons/react/dist/ssr';

/**
 * Duel top bar — the header row from the master design (frame 04, "Top").
 *
 * Three pieces, left to right: the duel id with a small icon, the chain
 * confirmation with its jade dot, and the live chip. The jade dot is the
 * design's proof-of-life colour, the same one the verifiable-steps timeline
 * uses for a confirmed step, and the ember chip is the brand's "happening
 * now".
 *
 * The chain label says CONFIRMADO only when the app really has confirmed the
 * duel on-chain; otherwise it states what is true instead of claiming more
 * than the app knows.
 */

interface DuelTopBarProps {
  /** Duel id as shown to the player, e.g. "1F4A". */
  duelId?: string;
  /** Whether the duel is confirmed on-chain. */
  confirmed: boolean;
  /** Whether the duel is live (a player is playing right now). */
  live: boolean;
}

export function DuelTopBar({ duelId, confirmed, live }: DuelTopBarProps) {
  return (
    <div className="flex w-full items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <SwordIcon size={14} weight="light" className="text-text-muted" aria-hidden="true" />
        <span className="font-display text-[10px] font-medium tracking-[0.08em] text-text-muted">
          {duelId ? `Duelo #${duelId}` : 'Duelo'}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`size-[5px] rounded-full ${confirmed ? 'bg-success' : 'bg-text-muted'}`}
            aria-hidden="true"
          />
          <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-muted">
            {confirmed ? 'Ronin · confirmado' : 'Ronin · pendiente'}
          </span>
        </div>

        {live && (
          <span className="flex h-6 items-center gap-1.5 rounded-full bg-accent/10 px-[9px]">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-display text-[9.5px] font-medium uppercase tracking-[0.12em] text-accent">
              En vivo
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
