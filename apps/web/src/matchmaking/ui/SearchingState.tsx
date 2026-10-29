'use client';

import { CheckIcon, XIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatElapsedTime } from '@/matchmaking/data/matchmaking-data';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

/**
 * Searching screen — the composition of the master design's frame 02.
 *
 * What the frame asks for and where each piece comes from:
 *   - the queue name ("Cola única · VRF") and the tier: static/tier data;
 *   - the elapsed clock and the 30 s window: the real search timer;
 *   - how many players are waiting: the worker's live queue size, served
 *     through /api/stats. It used to be a mock constant, which meant the
 *     number only ever appeared in demo builds;
 *   - the three guarantees: statements that are true by construction
 *     (escrowed pot, server-assigned game, VRF-verifiable result).
 *
 * The design also shows an average wait ("espera media 8,4 s"). The protocol
 * has no such measurement, so it is left out rather than invented — the same
 * rule the ticker follows (design/HANDOFF-v2.md §6.7).
 */

interface SearchingStateProps {
  elapsedMs: number;
  onCancel: () => void;
  /** Tier line from the design, e.g. "Tier $5". */
  tierLabel?: string;
  /** Search window in seconds; the design shows 30. */
  budgetSeconds?: number;
  /** Assigned game, when the caller already knows it. */
  gameName?: string;
  /** Average wait time from stats (may be absent — S5: no invented data). */
  avgWaitTime?: string | null;
}

/** Queue size from the public stats endpoint; null while unknown or absent. */
function useQueueSize(): number | null {
  const [queueSize, setQueueSize] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        if (cancelled || !body || typeof body !== 'object') return;
        const queued = (body as { stats?: { queued?: unknown } }).stats?.queued;
        if (typeof queued === 'number' && Number.isSafeInteger(queued) && queued >= 0) {
          setQueueSize(queued);
        }
      })
      // Fail-open to "no number": the search itself must not break because a
      // counter is unavailable.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return queueSize;
}

export function SearchingState({
  elapsedMs,
  onCancel,
  tierLabel,
  budgetSeconds = 30,
  avgWaitTime,
}: SearchingStateProps) {
  const queueSize = useQueueSize();
  const remaining = Math.max(0, budgetSeconds - Math.floor(elapsedMs / 1000));

  return (
    <div className="flex w-full flex-col items-center gap-6" role="status" aria-live="polite">
      {/* Top Row (frame 02): back to the lobby, tier badge, and queue badges */}
      <div className="flex w-full items-center justify-between">
        <Link
          href="/lobby"
          className="font-body text-[11px] text-text-secondary underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Volver a la arena
        </Link>
        <div className="flex items-center gap-2">
          {/* Queue badges */}
          <span className="rounded-full border border-border-subtle bg-background-subtle px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-text-muted">
            COLA ÚNICA · VRF
          </span>
          {tierLabel && (
            <span className="rounded-full border border-border-subtle bg-background-subtle px-3 py-1 font-mono text-[11px] text-text-secondary tabular-nums">
              {tierLabel}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-display text-[46px] font-extrabold leading-none tracking-[-0.02em] text-foreground">
          Buscando rival…
        </h1>
        <p className="max-w-[420px] font-body text-[13px] leading-relaxed text-text-secondary">
          Cuando aparezca alguien del mismo tier, el duelo se crea y el bote queda bloqueado.
        </p>
      </div>

      <div className="flex items-center gap-6">
        <span
          role="timer"
          className="font-mono text-[32px] font-bold text-foreground tabular-nums"
          aria-label={`Tiempo de búsqueda: ${formatElapsedTime(elapsedMs)}`}
        >
          {formatElapsedTime(elapsedMs)}
        </span>
        <span className="font-display text-[24px] font-bold text-accent" aria-hidden="true">
          VS
        </span>
        <span
          aria-hidden="true"
          className="flex h-[92px] w-[92px] items-center justify-center rounded-2xl bg-background-subtle font-display text-[40px] font-semibold text-text-muted"
        >
          ?
        </span>
        <span className="font-body text-[11px] text-text-muted">Tú</span>
      </div>
      <span className="font-body text-[12px] text-text-muted">Buscando…</span>

      {/* Timer details: remaining + budget + optional avg wait */}
      <div className="flex flex-col items-center gap-1.5 text-center">
        {avgWaitTime ? (
          <span className="font-body text-[13px] text-text-secondary">
            espera media {avgWaitTime}
          </span>
        ) : null}
        {queueSize !== null && (
          <span className="font-body text-[12px] text-text-muted">
            {queueSize} {queueSize === 1 ? 'jugador en cola' : 'jugadores en cola'}
          </span>
        )}
        <span className="font-mono text-[11px] text-text-muted tabular-nums">
          {remaining}s de {budgetSeconds}s
        </span>
      </div>

      <ul
        style={{ borderTop: '1px solid var(--line)' }}
        className="flex w-full flex-col items-start gap-2 pt-4"
      >
        {['Bote en escrow on-chain', 'Juego asignado al azar', 'Resultado verificable por VRF'].map(
          (item) => (
            <li
              key={item}
              className="flex items-center gap-2 font-body text-[12px] text-text-muted"
            >
              <CheckIcon size={12} weight="bold" className="text-success" aria-hidden="true" />
              {item}
            </li>
          ),
        )}
      </ul>

      <div className="flex items-center gap-2.5">
        <m.button
          type="button"
          onClick={onCancel}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex h-[44px] items-center gap-2 rounded-sm border border-line-strong px-6 font-display text-[13px] font-medium text-text-secondary transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          )}
          aria-label="Cancelar búsqueda y volver al lobby"
        >
          <XIcon size={16} weight="light" aria-hidden="true" />
          Cancelar búsqueda
        </m.button>
        {/* Both actions end the search and return to the lobby, which is where
            the tier is picked: that is what changing tier means here. */}
        <m.button
          type="button"
          onClick={onCancel}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring.press}
          className={cn(
            'flex h-[44px] items-center gap-2 rounded-sm bg-accent px-6 font-display text-[13px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          )}
          aria-label="Cambiar de tier"
        >
          Cambiar de tier
        </m.button>
      </div>

      <p className="max-w-[360px] text-center font-body text-[11px] leading-relaxed text-text-muted">
        Cancelar no cuesta nada. Tu saldo solo se bloquea cuando hay rival.
      </p>
    </div>
  );
}
