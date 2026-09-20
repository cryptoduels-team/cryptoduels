/**
 * LiveActivityFeed — real-time on-chain duel result feed.
 *
 * Watches the DuelResolved event from the vault contract and displays
 * the most recent 5 resolved duels. Styled with Tailwind tokens.
 *
 * Mounting:
 *   This component is self-contained and does NOT mount itself into any
 *   layout or page section. Suggested mount locations:
 *     - apps/web/src/landing/HeroLanding.tsx — below the hero section
 *     - apps/web/src/landing/PageSections.tsx — in a dedicated "Live Activity" section
 *     - apps/web/src/landing/Layout.tsx — sidebar or bottom-bar
 *   Choose the section that best fits the design intent; the component
 *   is exported for integration but remains unmounted.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

// --- Types ---

interface DuelEvent {
  id: bigint;
  winner: `0x${string}`;
  dedupeKey: string;
}

/** Deduplication key: txHash + logIndex. */
function dedupeKey(log: unknown): string {
  const raw = log as Record<string, unknown>;
  const tx = (raw.transactionHash as string) ?? '';
  const idx = String(raw.logIndex ?? 0);
  return `${tx}:${idx}`;
}

/** Truncate an address: 0xABCDEF…0123 (first 6 + last 4). */
function shortenAddress(addr: `0x${string}`): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

// --- Component ---

const MAX_ENTRIES = 5;

export function LiveActivityFeed() {
  const [events, setEvents] = useState<DuelEvent[]>([]);
  const seenKeysRef = useRef<Set<string>>(new Set());

  // --- Wagmi event subscription ---
  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS,
    onLogs: (logs) => {
      for (const log of logs) {
        const args = (log as Record<string, unknown>).args as Record<string, unknown> | undefined;
        if (!args) continue;

        const duelId = BigInt(args.duelId as number | bigint | string);
        const winner = args.winner as `0x${string}`;
        const key = dedupeKey(log);

        // Skip duplicates
        if (seenKeysRef.current.has(key)) continue;
        seenKeysRef.current.add(key);

        setEvents((prev) => {
          const next = [{ id: duelId, winner, dedupeKey: key }, ...prev];
          return next.slice(0, MAX_ENTRIES);
        });
      }
    },
  });

  // --- Cleanup old keys to avoid unbounded growth ---
  useEffect(() => {
    if (events.length < MAX_ENTRIES * 2) return;
    // Keep only keys for visible events
    const visibleKeys = new Set(events.map((e) => e.dedupeKey));
    seenKeysRef.current = visibleKeys;
  }, [events]);

  // --- Render ---
  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-[--color-border-default] bg-[--color-bg-canvas] p-4 text-center text-sm text-[--color-text-secondary]">
        Aún no hay duelos resueltos en vivo
      </div>
    );
  }

  return (
    <ul className="divide-y divide-[--color-border-default] rounded-lg border border-[--color-border-default] bg-[--color-bg-canvas]">
      {events.map((event) => (
        <li key={event.dedupeKey} className="px-4 py-3 text-sm">
          <span className="text-[--color-text-primary]">Duel #{event.id} resuelto</span>{' '}
          <span className="text-[--color-text-secondary]">
            ganador {shortenAddress(event.winner)}
          </span>
        </li>
      ))}
    </ul>
  );
}
