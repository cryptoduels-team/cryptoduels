'use client';

import { useEffect, useState } from 'react';

/**
 * Countdown displays shared by QueueSection.
 *
 * Extracted from QueueSection.tsx to stay under the 400-line file cap (GGA
 * F3-G7). Pure display: they take the expiry and render the remaining time,
 * ticking once per second. No wallet, no context — props only.
 */

export function Countdown({ expiresAt }: { expiresAt: bigint }) {
  const [seconds, setSeconds] = useState(
    Math.max(0, Number(expiresAt - BigInt(Math.floor(Date.now() / 1000)))),
  );

  useEffect(() => {
    if (seconds <= 0) return;
    const id = setInterval(() => {
      setSeconds((prev) => Math.max(0, prev - 1));
    }, 1_000);
    return () => clearInterval(id);
  }, [seconds]);

  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;

  return (
    <span className="font-mono text-[14px] tabular-nums" aria-live="polite">
      {minutes}:{secs.toString().padStart(2, '0')}
    </span>
  );
}

export function CommitCountdown({ expiresAt }: { expiresAt: number }) {
  const [remaining, setRemaining] = useState(
    Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
  );

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining((prev) => Math.max(0, prev - 1));
    }, 1_000);
    return () => clearInterval(id);
  }, [remaining]);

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
