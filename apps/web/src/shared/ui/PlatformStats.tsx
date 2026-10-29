'use client';

import { type ProductStats, parseStatsResponse } from '@cryptoduels/shared/schemas/product-stats';
import { useEffect, useState } from 'react';

/**
 * Platform stats strip — single source of truth below the nav on product routes.
 *
 * Renders the four platform counters (EN JUEGO, EN ESCROW, RESUELTOS HOY, MEDIA)
 * on the left and the Ronin block indicator on the right. Values fall back to
 * zero/hidden when the stats endpoint is unavailable or returns null, per S5
 * (no invented data).
 *
 * Layout: 1440px design — 10px left/right padding, 1px divider between stats,
 * small-caps labels, monospace values.
 */

const EMPTY: ProductStats = {
  activeDuels: 0,
  queued: 0,
  escrowUsdc: 0,
  resolvedToday: 0,
  avgResolutionMs: null,
};

const BLOCK_NUMBER_KEY = 'platform:block-number';

/** Read a block number from sessionStorage, set by the WS shell on connect. */
function readBlockNumber(): number | null {
  try {
    const raw = sessionStorage.getItem(BLOCK_NUMBER_KEY);
    return raw ? parseInt(raw, 10) : null;
  } catch {
    return null;
  }
}

export function PlatformStats() {
  const [stats, setStats] = useState<ProductStats>(EMPTY);
  const [blockNumber, setBlockNumber] = useState<number | null>(readBlockNumber);

  useEffect(() => {
    let cancelled = false;

    // Fetch platform stats
    fetch('/api/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        if (cancelled || !body || typeof body !== 'object') return;
        const parsed = parseStatsResponse(body)?.stats;
        if (parsed) setStats(parsed);
      })
      .catch(() => {
        // Non-critical fetch: the strip falls back to zeros by design (S5);
        // the warning keeps the failure visible instead of a silent catch.
        console.warn('[platform-stats] /api/stats unreachable, using zeros');
      });

    // Listen for block updates via storage events (cross-tab sync)
    const onStorage = (e: StorageEvent) => {
      if (e.key === BLOCK_NUMBER_KEY && e.newValue) {
        setBlockNumber(parseInt(e.newValue, 10));
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Also poll for block number via broadcast channel if available
  useEffect(() => {
    try {
      const bc = new BroadcastChannel('platform-stats');
      bc.onmessage = (evt) => {
        if (evt.data?.type === 'block-number' && typeof evt.data.number === 'number') {
          setBlockNumber(evt.data.number);
        }
      };
      // Request current value
      bc.postMessage({ type: 'ping' });
      return () => bc.close();
    } catch {
      // BroadcastChannel not available — block number falls back to sessionStorage
    }
  }, []);

  // Sync block number from BroadcastChannel to sessionStorage for cross-tab
  useEffect(() => {
    if (blockNumber !== null) {
      try {
        sessionStorage.setItem(BLOCK_NUMBER_KEY, String(blockNumber));
      } catch {
        // sessionStorage may be unavailable in private browsing
      }
    }
  }, [blockNumber]);

  // Compute human-readable values
  const seconds =
    stats.avgResolutionMs === null ? null : Math.round(stats.avgResolutionMs / 100) / 10;

  return (
    <div
      data-slot="platform-stats"
      className="flex w-full items-center justify-between border-b border-border/40 bg-background-surface/80 px-4 py-1.5 text-[10px] font-medium tracking-wider text-text-dimmed sm:px-8 lg:px-[60px]"
    >
      <div className="flex items-center gap-0">
        {/* EN JUEGO */}
        <span className="flex items-center gap-1.5">
          <span className="text-text-muted">EN JUEGO</span>
          <span className="font-mono font-semibold text-foreground">{stats.activeDuels}</span>
        </span>

        <span aria-hidden="true" className="mx-3 h-3 w-px bg-border" />

        {/* EN ESCROW */}
        <span className="flex items-center gap-1.5">
          <span className="text-text-muted">EN ESCROW</span>
          <span className="font-mono font-semibold text-foreground">{stats.escrowUsdc ?? 0}</span>
          <span className="text-text-dimmed">USDC</span>
        </span>

        <span aria-hidden="true" className="mx-3 h-3 w-px bg-border" />

        {/* RESUELTOS HOY */}
        <span className="flex items-center gap-1.5">
          <span className="text-text-muted">RESUELTOS HOY</span>
          <span className="font-mono font-semibold text-foreground">{stats.resolvedToday}</span>
        </span>

        <span aria-hidden="true" className="mx-3 h-3 w-px bg-border" />

        {/* MEDIA */}
        <span className="flex items-center gap-1.5">
          <span className="text-text-muted">MEDIA</span>
          <span className="font-mono font-semibold text-green-500">{seconds ?? 0}</span>
          <span className="text-text-dimmed">s</span>
        </span>
      </div>

      {/* Right: Ronin + Block */}
      <div className="flex items-center gap-1.5">
        <span className="flex items-center gap-1">
          <span className="size-1.5 animate-pulse rounded-full bg-green-500" />
          <span>RONIN</span>
        </span>
        <span className="text-text-dimmed">·</span>
        <span className="flex items-center gap-1">
          <span className="text-text-dimmed">BLOQUE</span>
          <span className="font-mono font-semibold text-foreground">
            {blockNumber ? blockNumber.toLocaleString('es-ES') : '—'}
          </span>
        </span>
      </div>
    </div>
  );
}
