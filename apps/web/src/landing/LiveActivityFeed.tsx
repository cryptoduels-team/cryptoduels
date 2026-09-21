/**
 * LiveActivityFeed — watches DuelResolved on-chain events, displays last 5.
 *
 * Settled-on-chain events are never removed (no reorg handling; feed is an
 * ephemeral 5-entry display).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { isAddress } from 'viem';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

// --- Types ---

interface ResolvedDuelEntry {
  id: bigint;
  winner: `0x${string}`;
  dedupeKey: string;
}

/** Truncate an address: 0xABCDEF…0123 (first 6 + last 4). */
function shortenAddress(addr: `0x${string}`): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

// --- Component ---

const MAX_ENTRIES = 5;

export function LiveActivityFeed() {
  const [events, setEvents] = useState<ResolvedDuelEntry[]>([]);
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
        try {
          const args = (log as Record<string, unknown>).args as Record<string, unknown> | undefined;
          if (!args) continue;

          const duelId = BigInt(args.duelId as number | bigint | string);
          const winner = args.winner as `0x${string}`;
          if (!isAddress(winner, { strict: false })) continue;

          const key = `${log.transactionHash as string}:${log.logIndex as number}`;

          // Skip duplicates
          if (seenKeysRef.current.has(key)) continue;
          seenKeysRef.current.add(key);

          setEvents((prev) => {
            const next = [{ id: duelId, winner, dedupeKey: key }, ...prev];
            return next.slice(0, MAX_ENTRIES);
          });
        } catch (err) {
          console.error('[LiveActivityFeed] malformed log', err);
        }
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

  // --- Cleanup on unmount ---
  useEffect(() => {
    return () => {
      seenKeysRef.current.clear();
    };
  }, []);

  // --- Render ---
  if (events.length === 0) {
    return (
      <div
        aria-live="polite"
        aria-atomic="false"
        className="rounded-lg border border-[--color-border-default] bg-[--color-bg-canvas] p-4 text-center text-sm text-[--color-text-secondary]"
      >
        Aún no hay duelos resueltos en vivo
      </div>
    );
  }

  return (
    <ul
      aria-live="polite"
      aria-atomic="false"
      className="divide-y divide-[--color-border-default] rounded-lg border border-[--color-border-default] bg-[--color-bg-canvas]"
    >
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
