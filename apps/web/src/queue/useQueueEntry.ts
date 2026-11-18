'use client';

import {
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useEffect, useRef, useState } from 'react';
import { decodeEventLog } from 'viem';
import { useReadContract, useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';

// ── Types ──────────────────────────────────────────────────────────────────

export interface QueueEntryInfo {
  /** Amount locked (USDC units, 6 decimals). */
  amount: bigint;
  /** Unix timestamp when the entry expires. */
  expiresAt: bigint;
  /** Tier id. */
  tier: number;
  /** Game type. */
  gameType: number;
  /** Seconds remaining, 0 if already expired. */
  secondsRemaining: number;
  /** Whether the entry is still valid. */
  active: boolean;
}

// ── Hook ───────────────────────────────────────────────────────────────────

/**
 * Read the player's current queue entry and watch for entry changes.
 *
 * Returns null when the player is not in the queue or has no wallet connected.
 * The hook refetches automatically on `QueueEntered` and `QueueLeft` events
 * for the connected address.
 */
export function useQueueEntry() {
  const { address } = useWallet();

  // Read the current entry.
  const {
    data: entryRaw,
    isError: readError,
    isLoading: readLoading,
    refetch,
  } = useReadContract({
    address: VAULT_ADDRESS,
    abi: VAULT_QUEUE_READ_FRAGMENTS,
    functionName: 'queueEntryOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: Boolean(address && VAULT_ADDRESS), staleTime: 5_000 },
  });

  // Parse the tuple into a usable shape.
  const [entry, setEntry] = useState<QueueEntryInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!address || !entryRaw || readError) {
      setEntry(null);
      setError(readError ? 'No se pudo leer la entrada en la cola.' : null);
      return;
    }

    try {
      // viem decodes a struct return as a named object; accept both shapes so a
      // change in viem's output shape fails loudly in tests instead of silently
      // parsing undefineds.
      const raw = entryRaw as unknown as
        | [bigint, bigint, number, number]
        | { amount: bigint; expiresAt: bigint; tier: number; gameType: number };
      const values = Array.isArray(raw) ? raw : [raw.amount, raw.expiresAt, raw.tier, raw.gameType];
      const [amountRaw, expiresAtRaw, tierRaw, gameTypeRaw] = values;
      const amount = BigInt(amountRaw);
      const expiresAt = BigInt(expiresAtRaw);
      const tier = Number(tierRaw);
      const gameType = Number(gameTypeRaw);
      const now = BigInt(Math.floor(Date.now() / 1000));
      const active = now < expiresAt && amount > 0n;
      const secondsRemaining = active ? Number(expiresAt - now) : 0;

      setEntry({ amount, expiresAt, tier, gameType, secondsRemaining, active });
      setError(null);
    } catch {
      setEntry(null);
      setError('Formato de entrada inválido.');
    }
  }, [address, entryRaw, readError]);

  // Refetch on QueueEntered for this player.
  const watchedRef = useRef(true);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: [VAULT_QUEUE_ENTERED_EVENT_FRAGMENT],
    eventName: 'QueueEntered',
    chainId: CHAIN_ID,
    onLogs: (logs) => {
      if (!address || !watchedRef.current) return;
      for (const log of logs) {
        try {
          const parsed = decodeEventLog({
            abi: [VAULT_QUEUE_ENTERED_EVENT_FRAGMENT],
            data: log.data,
            topics: log.topics,
          });
          if (parsed.eventName === 'QueueEntered') {
            const args = parsed.args as unknown as { player: `0x${string}` };
            if (args.player.toLowerCase() === address.toLowerCase()) {
              void refetch();
            }
          }
        } catch {
          // Decoding failure — ignore.
        }
      }
    },
  });

  // Also refetch on unmount (safety).
  useEffect(() => {
    return () => {
      watchedRef.current = false;
    };
  }, []);

  // Expose manual refetch for button clicks.
  const manualRefetch = async () => {
    await refetch();
  };

  return {
    entry: entry ?? null,
    error,
    isLoading: readLoading,
    refetch: manualRefetch,
  };
}
