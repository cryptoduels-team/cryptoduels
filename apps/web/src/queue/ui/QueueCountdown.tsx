'use client';

import { useEffect, useState } from 'react';

/**
 * Countdown displays shared by QueueSection.
 *
 * Extracted from QueueSection.tsx to stay under the 400-line file cap (GGA
 * F3-G7). Pure display: they take the expiry and render the remaining time,
 * ticking once per second. No wallet, no context — props only.
 *
 * The remaining seconds are derived from the deadline on every render: the
 * deadline prop is the single source of truth (re-entering the queue delivers
 * a new one and the display follows it immediately), and recomputing from
 * `Date.now()` means a late interval tick cannot accumulate drift. The
 * interval only forces a re-render once per second — one per mount (or
 * deadline change) — and stops when the countdown reaches zero.
 */

function useRemainingSeconds(deadline: number): number {
  const [, setTick] = useState(0);
  const seconds = Math.max(0, deadline - Math.floor(Date.now() / 1000));
  const counting = seconds > 0;

  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setTick((t) => t + 1), 1_000);
    return () => clearInterval(id);
  }, [counting]);

  return seconds;
}

export function Countdown({ expiresAt }: { expiresAt: bigint }) {
  const seconds = useRemainingSeconds(Number(expiresAt));
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <span className="font-mono text-[14px] tabular-nums" aria-live="polite">
      {minutes}:{secs.toString().padStart(2, '0')}
    </span>
  );
}

export function CommitCountdown({ expiresAt }: { expiresAt: number }) {
  const remaining = useRemainingSeconds(expiresAt);
  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;

  return (
    <span className="font-mono text-[14px] tabular-nums text-accent" aria-live="polite">
      {minutes}:{secs.toString().padStart(2, '0')}
    </span>
  );
}

// ── Helper ─────────────────────────────────────────────────────────────────

export function truncateAddress(address: `0x${string}`): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
