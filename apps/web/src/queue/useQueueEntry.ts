'use client';

import {
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useEffect, useState } from 'react';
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
    // isFetching (not isLoading): with a cached value present, isLoading is
    // false while a background revalidation is in flight — gating the S5
    // bounce on isLoading alone let a STALE entry (a previous, expired one
    // for the same deterministic wallet) bounce the player out of
    // /matchmaking before the refetch landed (lobby-one-button e2e root
    // cause, obs 6990 series).
    isFetching: readFetching,
    // isSuccess is QUERY-scoped TanStack state (true from the first resolved
    // read until the next invalidation), NOT per-mount: inside the 5s
    // staleTime window a remount serves the previous read with no refetch at
    // all. The remount guard is !entryFetching (below); settled only
    // distinguishes "a read has answered for this key" (R2 docblock fix).
    isSuccess: readSettled,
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

  // Refetch when a queue event for this player lands. Both `QueueEntered` and
  // `QueueLeft` can be emitted by another tab (or the permissionless
  // releaseExpiredEntry), so the view read is refreshed on either one. wagmi
  // decodes the logs before the callback (viem watchContractEvent), so the
  // player is read straight off `args`; a full decode failure arrives with no
  // player and is skipped. Wagmi unsubscribes on unmount.
  const refetchIfMine = (logs: { args?: { player?: `0x${string}` } }[]) => {
    if (!address) return;
    for (const log of logs) {
      const player = log.args?.player;
      if (player !== undefined && player.toLowerCase() === address.toLowerCase()) {
        void refetch();
        return;
      }
    }
  };

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: [VAULT_QUEUE_ENTERED_EVENT_FRAGMENT],
    eventName: 'QueueEntered',
    chainId: CHAIN_ID,
    onLogs: refetchIfMine,
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: [VAULT_QUEUE_LEFT_EVENT_FRAGMENT],
    eventName: 'QueueLeft',
    chainId: CHAIN_ID,
    onLogs: refetchIfMine,
  });

  return {
    entry: entry ?? null,
    // Raw read result (pre-parse). Exposed for the S5 bounce gate: between a
    // settling read and the parse effect's commit, `entry` still holds the
    // previous state — bouncing on that render would evict a player whose
    // fresh read just arrived live (R2-M1 race, converged-recovery test).
    entryRaw: entryRaw ?? null,
    error,
    isLoading: readLoading,
    /** True while any entry revalidation is in flight (incl. cached reads). */
    isFetching: readFetching,
    /** Query-scoped: a read has answered for this key since last invalidation. */
    settled: readSettled,
    refetch,
  };
}
