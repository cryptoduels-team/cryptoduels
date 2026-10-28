'use client';

import { useEffect, useState } from 'react';
import { StatsCounter } from '@/landing/LandingAnimations';

/**
 * Landing stats — the four figures from the master design's frame 13.
 *
 * They used to be three hardcoded numbers marked "(demo)". Numbers a page
 * invents are worse than numbers it does not show, so these come from the same
 * public counter endpoint the lobby uses, and every value falls back to zero
 * while there is nothing measured yet: the product is still in development and
 * an honest zero is not a placeholder, it is the current state.
 *
 * Custody is the one constant here, and it is a property of the protocol, not
 * a measurement: funds sit in the contract, so the platform holds none.
 */

interface StatsPayload {
  resolvedToday: number;
  avgResolutionMs: number | null;
  escrowUsdc: number | null;
  activeDuels: number;
}

const EMPTY: StatsPayload = {
  resolvedToday: 0,
  avgResolutionMs: null,
  escrowUsdc: 0,
  activeDuels: 0,
};

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function readStats(stats: unknown): StatsPayload | null {
  if (!stats || typeof stats !== 'object') return null;
  const s = stats as Record<string, unknown>;
  if (!isCount(s.resolvedToday) || !isCount(s.activeDuels)) return null;
  return {
    resolvedToday: s.resolvedToday,
    activeDuels: s.activeDuels,
    avgResolutionMs: isCount(s.avgResolutionMs) ? s.avgResolutionMs : null,
    escrowUsdc: isCount(s.escrowUsdc) ? s.escrowUsdc : 0,
  };
}

export function StatsSection() {
  const [stats, setStats] = useState<StatsPayload>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        if (cancelled || !body || typeof body !== 'object') return;
        const parsed = readStats((body as { stats?: unknown }).stats);
        if (parsed) setStats(parsed);
      })
      // A counter that is unavailable leaves the zeros in place; the rest of
      // the page must not break because a metric endpoint blinked.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const seconds =
    stats.avgResolutionMs === null ? null : Math.round(stats.avgResolutionMs / 100) / 10;

  const figures = [
    { label: 'Duelos resueltos hoy', value: stats.resolvedToday },
    { label: 'Duelos en juego', value: stats.activeDuels },
    {
      label: 'Tiempo medio',
      value: seconds ?? 0,
      suffix: ' s',
    },
    { label: 'En escrow ahora', value: stats.escrowUsdc ?? 0, suffix: ' USDC' },
    { label: 'Custodia de la plataforma', value: 0, suffix: ' USDC' },
  ];

  return (
    <section aria-label="Estadísticas de la plataforma" className="py-8">
      <div className="mx-auto max-w-[1280px] px-6">
        <div className="rounded-2xl border border-border-subtle bg-background-subtle py-[18px] shadow-[var(--shadow-inner)]">
          <StatsCounter stats={figures} />
        </div>
      </div>
    </section>
  );
}
