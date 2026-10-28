'use client';

import { useEffect, useRef, useState } from 'react';

interface ProductStats {
  online: number;
  queued: number;
  activeDuels: number;
  resolvedDuels: number;
}

interface StatsPayload {
  timestamp: number;
  stats: ProductStats;
}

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

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function parseStats(body: unknown): ProductStats | null {
  if (!body || typeof body !== 'object') return null;
  const stats = (body as { stats?: unknown }).stats;
  if (!stats || typeof stats !== 'object') return null;
  const s = stats as Record<string, unknown>;
  if (!isCount(s.online) || !isCount(s.queued) || !isCount(s.activeDuels)) return null;
  if (!isCount(s.resolvedDuels)) return null;
  return {
    online: s.online,
    queued: s.queued,
    activeDuels: s.activeDuels,
    resolvedDuels: s.resolvedDuels,
  };
}

/**
 * Lobby ticker — live product counters.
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
          return res.json() as Promise<StatsPayload>;
        })
        .then((data) => {
          if (cancelled) return;
          const parsed = parseStats(data);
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
      <Metric label="En línea" value={stats.online} />
      <Metric label="En cola" value={stats.queued} />
      <Metric label="En juego" value={stats.activeDuels} />
      <Metric label="Resueltos" value={stats.resolvedDuels} />
      <span className="ml-auto font-display text-[11px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
        Ronin
      </span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="font-display text-[11px] font-medium uppercase tracking-[0.12em] text-text-dimmed">
        {label}
      </span>
      <span className="font-mono text-[12px] font-semibold text-text-secondary tabular-nums">
        {formatCount(value)}
      </span>
    </span>
  );
}
