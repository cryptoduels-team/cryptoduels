'use client';

import { useEffect, useState } from 'react';

/**
 * Countdown displays for the commit card.
 *
 * Extracted from the old lobby QueueSection to stay under the 400-line cap (GGA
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

/**
 * Remaining whole seconds until the deadline. Exported so the commit card can gate
 * the create-duel CTA on the same value the countdown renders (0 → expired).
 */
export function useRemainingSeconds(deadline: number): number {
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

/**
 * Commit-window countdown. The parent computes the remaining seconds once
 * (it gates the create-duel CTA on the same value): two components ticking the
 * same deadline would run two 1s intervals for one number. Anything non-finite
 * reads as already expired (0:00).
 */
export function CommitCountdown({ remainingSeconds }: { remainingSeconds?: number }) {
  const remaining =
    typeof remainingSeconds === 'number' && Number.isFinite(remainingSeconds)
      ? remainingSeconds
      : 0;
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
