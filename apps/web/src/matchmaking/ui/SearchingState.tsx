'use client';

import { CheckIcon, XIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';
import { useRnsNameForAddress } from '@/wallet/hooks/useRnsNameForAddress';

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
  /** Player wallet address (from useAccount / useWallet). */
  playerAddress?: `0x${string}`;
  /** Staked / entry amount for display (from the tier). */
  stakedAmount?: string;
  /** Average wait time from stats (may be absent — S5: no invented data). */
  avgWaitTime?: string | null;
}

/** Extract initials from a display name (RNS name like "kaito.ron" → "KA"). */
function initialsFrom(name: string): string {
  const base = name.endsWith('.ron') ? name.slice(0, -4) : name;
  const parts = base.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0] ? parts[0].slice(0, 2).toUpperCase() : '';
}

/** Player's own pod — avatar + name + "TÚ" chip + address + stake. */
function PlayerPod({ address, stakedAmount }: { address: `0x${string}`; stakedAmount?: string }) {
  const { data: rnsName } = useRnsNameForAddress({ address });
  const displayName = rnsName || '';
  const initial = rnsName ? initialsFrom(rnsName) : address.slice(2, 4).toUpperCase();

  return (
    <div className="flex flex-col gap-2">
      {/* Avatar circle */}
      <div className="flex h-[56px] w-[56px] items-center justify-center rounded-full border-[2px] border-accent bg-background-subtle text-foreground">
        <span className="font-mono text-[16px] font-medium">{initial}</span>
      </div>
      {/* Name row */}
      <div className="flex items-center gap-1.5">
        {displayName && (
          <span className="font-body text-[14px] font-medium text-foreground">{displayName}</span>
        )}
        <span className="rounded-[3px] border border-border-subtle bg-accent-bg-faint px-1.5 py-px font-mono text-[9.5px] font-medium text-accent tracking-[0.08em]">
          TÚ
        </span>
      </div>
      {/* Truncated address */}
      <span className="font-mono text-[10px] text-text-muted">
        {address.slice(0, 6)}…{address.slice(-4)}
      </span>
      {/* Staked amount */}
      {stakedAmount ? (
        <span className="font-mono text-[10px] text-text-secondary">
          {stakedAmount} USDC en juego
        </span>
      ) : null}
    </div>
  );
}

/** Queue size from the public stats endpoint. */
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
  playerAddress,
  stakedAmount,
  avgWaitTime,
}: SearchingStateProps) {
  const queueSize = useQueueSize();
  // Timer shows elapsed time in mm:ss (the design shows 00:07 at 7 s elapsed).
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const timeStr = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return (
    <div className="flex w-full flex-col items-center gap-6" role="status" aria-live="polite">
      {/* Top Row: back button + queue/tier badges */}
      <div className="flex w-full items-center justify-between">
        <Link
          href="/lobby"
          className="font-body text-[11px] text-text-secondary underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Volver a la arena
        </Link>
        <div className="flex items-center gap-2">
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

      {/* Center zone */}
      <div className="flex flex-col items-center gap-4 text-center">
        {/* Eyebrow: BUSCANDO RIVAL chip */}
        <span className="flex h-[24px] items-center gap-1.5 rounded-full border border-border-subtle bg-accent-bg-subtle px-3 font-mono text-[9.5px] font-medium text-accent tracking-[0.08em]">
          <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-accent" />
          BUSCANDO RIVAL
        </span>
        <h1 className="font-display text-[46px] font-extrabold leading-none tracking-[-0.02em] text-foreground">
          Buscando rival…
        </h1>
        <p className="max-w-[420px] font-body text-[13px] leading-relaxed text-text-secondary">
          Cuando aparezca alguien del mismo tier, el duelo se crea y el bote queda bloqueado.
        </p>
      </div>

      {/* Arena: player pod — VS rings — opponent slot */}
      <div className="flex w-full max-w-[780px] items-center justify-between gap-0">
        {/* Player pod */}
        {playerAddress ? (
          <PlayerPod address={playerAddress} stakedAmount={stakedAmount} />
        ) : (
          <span className="flex h-[170px] w-[224px] items-center justify-center font-body text-[14px] text-text-muted">
            Conecta tu billetera
          </span>
        )}

        {/* VS rings */}
        <div className="relative h-[170px] w-[170px] shrink-0">
          <div className="absolute left-0 top-0 h-[170px] w-[170px] rounded-full border border-border-subtle" />
          <div className="absolute left-[20px] top-[20px] h-[130px] w-[130px] rounded-full border border-border-subtle" />
          <div className="absolute left-[40px] top-[40px] h-[90px] w-[90px] rounded-full border border-border-subtle bg-background-elevated" />
          <span className="absolute left-[73px] top-[72px] font-mono text-[11px] tracking-[0.12em] text-text-secondary">
            VS
          </span>
        </div>

        {/* Opponent slot */}
        <div className="relative flex h-[170px] w-[224px] flex-col items-center justify-center gap-2.5">
          <span className="flex h-[56px] w-[56px] items-center justify-center rounded-full border border-border bg-background-elevated font-display text-[24px] font-semibold text-text-muted">
            ?
          </span>
          <span className="font-body text-[14px] font-medium text-text-secondary">
            Buscando oponente
          </span>
          {queueSize !== null && (
            <span className="font-mono text-[10px] text-text-muted tabular-nums">
              {queueSize} {queueSize === 1 ? 'jugador en cola' : 'jugadores en cola'}
            </span>
          )}
        </div>
      </div>

      {/* Timer row */}
      <div className="flex items-end gap-3">
        <span
          role="timer"
          className="font-mono text-[40px] font-medium tracking-[-0.01em] text-foreground"
          aria-label={`Tiempo de búsqueda: ${timeStr}`}
        >
          {timeStr}
        </span>
        <div className="flex flex-col items-start gap-0.5">
          <span className="font-mono text-[9px] font-normal tracking-[0.08em] uppercase text-text-muted">
            de {budgetSeconds} s
          </span>
          {avgWaitTime ? (
            <span className="font-body text-[10px] text-success">espera media {avgWaitTime}</span>
          ) : null}
        </div>
      </div>

      {/* Trust strip */}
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

      {/* CTAs */}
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
