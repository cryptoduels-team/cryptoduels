'use client';

import { type ProductStats, parseStatsResponse } from '@cryptoduels/shared/schemas/product-stats';
import { useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 30_000;

/**
 * Thousands separator, es-ES style, without Intl.
 *
 * The runtime ICU data is not guaranteed: a small-ICU build formats 1234 as
 * "1234" for es-ES, so the same code would render differently in the browser
 * and in a test runner. A counter that reads differently depending on the
 * environment is a bug waiting to be reported, so the separator is explicit.
 */
function formatCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Seconds with one decimal, es-ES comma, from milliseconds. */
function formatSeconds(ms: number): string {
  const seconds = ms / 1000;
  const rounded = Math.round(seconds * 10) / 10;
  return `${String(rounded).replace('.', ',')} s`;
}

/** Whole USDC, es-ES separators. */
function formatUsdc(value: number): string {
  return formatCount(Math.round(value));
}

/**
 * Lobby ticker — live product counters.
 *
 * The four figures and their order come from the master design (frame 04,
 * Ticker): EN JUEGO, EN ESCROW, RESUELTOS HOY, MEDIA.
 *
 * The design rule this respects (design/HANDOFF-v2.md §6.7): the counters come
 * from real metrics, and when they are unavailable the ticker does not render.
 * An invented zero on a money platform is trust debt, so a failed or malformed
 * read renders nothing rather than a plausible-looking number.
 *
 * Colour is never the only signal: each figure carries its own label.
 */
export function LobbyTicker() {
  const [stats, setStats] = useState<ProductStats | null>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      fetch('/api/stats')
        .then((res) => {
          if (!res.ok) throw new Error('unavailable');
          return res.json() as Promise<unknown>;
        })
        .then((data) => {
          if (cancelled) return;
          const parsed = parseStatsResponse(data)?.stats ?? null;
          // Malformed payload hides the ticker; it never falls back to zeros.
          setStats(parsed);
        })
        .catch(() => {
          if (!cancelled) setStats(null);
        });
    };

    load();

    const interval = setInterval(() => {
      if (visibleRef.current) load();
    }, POLL_INTERVAL_MS);

    // Pause polling while the tab is hidden — thousands of idle tabs must not
    // keep a fleet of serverless functions warm.
    const onVisibility = () => {
      visibleRef.current = !document.hidden;
      if (visibleRef.current) load();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  if (!stats) return null;

  return (
    <div
      className="flex h-[34px] w-full items-center gap-6 border-b border-border bg-background-subtle px-4 sm:px-8 lg:px-[60px]"
      role="status"
      aria-label="Estado del juego en vivo"
    >
      <Metric label="En juego" value={formatCount(stats.activeDuels)} />
      {stats.escrowUsdc !== null && (
        <Metric label="En escrow" value={`${formatUsdc(stats.escrowUsdc)} USDC`} />
      )}
      <Metric label="Resueltos hoy" value={formatCount(stats.resolvedToday)} />
      {stats.avgResolutionMs !== null && (
        <Metric label="Media" value={formatSeconds(stats.avgResolutionMs)} />
      )}
      <span className="ml-auto font-display text-[11px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
        Ronin
      </span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="font-display text-[11px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
        {label}
      </span>
      <span className="font-mono text-[12px] font-semibold text-text-secondary tabular-nums">
        {value}
      </span>
    </span>
  );
}
