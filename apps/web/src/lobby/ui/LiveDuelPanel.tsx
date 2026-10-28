'use client';

import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr';

/**
 * Live Duel Panel — shows active duels happening right now.
 *
 * Layout: vertical, gap 16, padding 24, fixed width 420, surface background.
 *   - Head: "En vivo ahora" + branded chip
 *   - Rows: one per active duel (name vs short addr, game name, amount + dot)
 *   - Security note: static copy, always renders
 *
 * Spec: S4 (Body → Main Row → Live Panel)
 * No invented data: rows absent when there's no live data.
 */

export interface LiveDuelRow {
  player1: string;
  player2: string;
  gameName: string;
  amount: string;
}

interface LiveDuelPanelProps {
  duels?: readonly LiveDuelRow[] | null;
}

export function LiveDuelPanel({ duels }: LiveDuelPanelProps) {
  const hasDuels = duels !== null && duels !== undefined && duels.length > 0;

  return (
    <div className="flex h-[420px] w-[420px] shrink-0 flex-col gap-4 rounded-xl border border-line bg-surface p-6">
      {/* Head */}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[15px] font-semibold leading-tight text-text-primary">
          En vivo ahora
        </h2>

        {/* Branded chip */}
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full px-[9px]">
          <span
            className="inline-block size-[6px] shrink-0 rounded-sm bg-brand"
            aria-hidden="true"
          />
          <span className="font-display text-[9.5px] font-semibold tracking-[0.08em] text-brand">
            EN JUEGO
          </span>
        </span>
      </div>

      {/* Rows */}
      {hasDuels ? (
        <ul className="flex flex-col" aria-label="Duelos en vivo">
          {duels.map((duel) => (
            <LiveDuelRowComponent key={`${duel.player1}-${duel.gameName}`} duel={duel} />
          ))}
        </ul>
      ) : null}

      {/* Security note — static copy, always renders */}
      <div className="mt-auto flex gap-2 rounded-sm bg-card p-3">
        <ShieldCheckIcon size={14} weight="fill" className="shrink-0 text-win" aria-hidden="true" />
        <p className="flex-1 text-[10.5px] leading-relaxed text-text-muted">
          Cada bote está bloqueado en el contrato antes de empezar. El backend nunca custodia tu
          dinero.
        </p>
      </div>
    </div>
  );
}

function LiveDuelRowComponent({ duel }: { duel: LiveDuelRow }) {
  // Truncate address for display
  const shortAddr = truncateAddress(duel.player2);

  return (
    <li className="flex items-center justify-between border-t border-line py-[9px]">
      <div className="flex flex-col gap-[3px]">
        <span className="font-display text-[10.5px] text-text-secondary">
          {duel.player1} vs {shortAddr}
        </span>
        <span className="font-display text-[11px] text-text-muted">{duel.gameName}</span>
      </div>

      <div className="flex items-center gap-2">
        <span className="font-display text-[11px] font-medium text-text-primary">
          {duel.amount} USDC
        </span>
        <span className="inline-block size-[5px] shrink-0 rounded-sm bg-brand" aria-hidden="true" />
      </div>
    </li>
  );
}

/**
 * Truncate an address for display: first 6 + last 4 chars.
 * This is the same pattern used in the nav's truncated address display.
 */
function truncateAddress(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
