/**
 * LiveActivityFeed — client-side "live activity feed" for the CryptoDuels landing page.
 *
 * Fetches the worker's proxied feed from /api/activity every 20 s, renders up
 * to 8 recent resolved duels with game name, players, prize, and relative time.
 *
 * Design decisions (intentional deviations documented):
 *
 * - NOT cached: real-time chain events must show current data. The landing page
 *   is RSC but this client island is the exception — kept self-contained.
 * - Plain `fetch` instead of TanStack Query (landing-page-patterns/live-activity-feed):
 *   the marketing landing is a high-value first-visit surface; pulling in
 *   @tanstack/react-query (~12 KB gzipped) just for a polling feed is wasteful.
 *   setInterval + manual cleanup is sufficient for this simple pattern.
 *
 * See: landing-page-patterns/live-activity-feed
 */
'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { ResolvedDuelActivity } from '@cryptoduels/shared/types/activity';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { formatUnits } from 'viem';
import { motionTokens } from '@/shared/lib/motion-tokens';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FeedData {
  readonly timestamp: number;
  readonly feed: readonly ResolvedDuelActivity[];
}

interface FeedItem {
  readonly id: string;
  readonly gameName: string;
  readonly winnerShort: string;
  readonly loserShort: string;
  readonly loserFull?: string;
  readonly prizeUsdc: string;
  readonly relativeTime: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Truncate address as 0x1234…abcd. */
function shortAddr(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** Format prize from raw 6-decimal USDC string to display amount. */
function formatPrize(rawPrize: string): string {
  // Boundary guard: /api/activity is external input, and BigInt() throws on a
  // malformed value — that would take down the whole landing page for one bad row.
  if (!/^\d+$/.test(rawPrize)) return '—';
  const formatted = formatUnits(BigInt(rawPrize), 6);
  // Remove trailing zeros after decimal point for clean display
  const parts = formatted.split('.');
  if (parts.length === 1) return parts[0];
  return `${parts[0]}.${parts[1].replace(/0+$/, '')}`;
}

/** Spanish relative time (RAE: "hace N segundos/minutos/horas"), manual units —
 * Intl.RelativeTimeFormat('es') yields the same wording; the manual form keeps
 * the bundle free of locale data for a fixed three-unit granularity. */
function relativeTimeMs(msAgo: number): string {
  const seconds = Math.floor(msAgo / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (seconds < 60) {
    return `hace ${seconds} segundo${seconds !== 1 ? 's' : ''}`;
  }
  if (minutes < 60) {
    return `hace ${minutes} minuto${minutes !== 1 ? 's' : ''}`;
  }
  return `hace ${hours} hora${hours !== 1 ? 's' : ''}`;
}

/**
 * Transform feed data into renderable items.
 *
 * Sorts by resolvedAt descending (newest first) and takes the top 8.
 * Addresses are public by design — never log full addresses.
 */
function toItems(feed: readonly ResolvedDuelActivity[]): FeedItem[] {
  const now = Date.now();

  return [...feed]
    .sort((a, b) => b.resolvedAt - a.resolvedAt)
    .slice(0, 8)
    .map((entry) => {
      const gameMeta = GAME_META[entry.gameType];
      const gameName = gameMeta?.name ?? 'Duelo';
      const age = now - entry.resolvedAt;

      return {
        id: entry.duelId,
        gameName,
        winnerShort: shortAddr(entry.winner),
        loserShort: entry.loser ? shortAddr(entry.loser) : '',
        loserFull: entry.loser,
        prizeUsdc: formatPrize(entry.prize),
        relativeTime: relativeTimeMs(age),
      };
    });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function LiveActivityFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [error, setError] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const visibleRef = useRef(true);

  // Stable ref: interval reads the ref (latest function) on each tick.
  // This avoids re-subscribing on every render (no useCallback needed —
  // React Compiler already memoizes what it can).
  const fetchFeedRef = useRef(() => {
    // default no-op; replaced immediately on mount via ref assignment below
  });

  useEffect(() => {
    // Assign the current render's fetch logic to the ref — always latest.
    fetchFeedRef.current = () => {
      fetch('/api/activity')
        .then((res) => {
          if (!res.ok) throw new Error('unavailable');
          return res.json() as Promise<FeedData>;
        })
        .then((data) => {
          setError(false);
          if (data.feed && data.feed.length > 0) {
            setItems(toItems(data.feed));
          } else {
            // Empty feed — component renders nothing (graceful degradation).
            setItems([]);
          }
        })
        .catch(() => {
          setError(true);
        });
    };

    // Initial fetch on mount
    fetchFeedRef.current();

    // Interval: poll every 20 s — reads from ref, no effect re-subscribe.
    intervalRef.current = setInterval(() => {
      if (visibleRef.current) {
        fetchFeedRef.current();
      }
    }, 20_000);

    // Page Visibility API: pause polling while tab is hidden
    const handleVisibilityChange = () => {
      visibleRef.current = !document.hidden;
      if (visibleRef.current) {
        // Immediate refresh on becoming visible
        fetchFeedRef.current();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      // Cleanup: clear interval and remove listener
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Error or empty → render NOTHING (graceful degradation, no fake data).
  if (error || items.length === 0) {
    return null;
  }

  return (
    <section aria-label="Actividad reciente" className="relative overflow-hidden py-12">
      <div className="mx-auto max-w-[1400px] px-6">
        {/* Section header */}
        <div className="mb-6 text-center">
          <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-semibold tracking-tight text-foreground">
            Actividad en vivo
          </h2>
          <p className="mt-2 max-w-md mx-auto text-sm text-text-secondary">
            Duelos resueltos recientemente en la blockchain.
          </p>
        </div>

        {/* Activity list */}
        <ul role="log" aria-live="off" className="mx-auto max-w-2xl space-y-2">
          <AnimatePresence mode="popLayout">
            {items.map((item) => (
              <m.li
                key={item.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{
                  duration: motionTokens.durationS.enter,
                  ease: motionTokens.ease.out,
                }}
                className="rounded-xl border border-border-subtle bg-background-subtle px-4 py-3 text-sm leading-relaxed text-text-secondary transition-colors hover:border-border hover:bg-background-subtle/80"
              >
                <span className="text-foreground font-medium">{item.gameName}</span>
                {' · '}
                <span>{item.winnerShort}</span>
                {' venció a '}
                <span title={item.loserFull || undefined}>{item.loserShort}</span>
                {' · '}
                <span className="tabular-nums font-medium text-foreground">
                  {item.prizeUsdc} USDC
                </span>
                {' · '}
                <time className="text-text-dimmed">{item.relativeTime}</time>
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      </div>
    </section>
  );
}
