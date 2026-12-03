'use client';

import {
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useCallback, useEffect, useState } from 'react';
import { useReadContract, useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';

// ── Types ──────────────────────────────────────────────────────────────

/**
 * Stable identity for both queue-event watchers: wagmi's effect deps include
 * `abi`, so a per-render array recreates the filter subscription every render
 * (prod 400 loop — QE.18). One module-level array serves both watchers.
 */
const QUEUE_EVENT_FRAGMENTS = [
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
] as const;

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

  const {
    data: entryRaw,
    isError: readError,
    isLoading: readLoading,
    // isFetching (not isLoading): with a cached value present, isLoading is
    // false while a background revalidation is in flight — gating the S5
    // bounce on isLoading alone let a STALE entry bounce the player out of
    // /matchmaking before the refetch landed (obs 6990 root cause).
    isFetching: readFetching,
    // isSuccess is QUERY-scoped TanStack state (true from the first resolved
    // read until the next invalidation), NOT per-mount: inside the 5s staleTime
    // window a remount serves the previous read with no refetch at all. The
    // remount guard is !entryFetching; settled only distinguishes "answered
    // for this key".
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

  const [entry, setEntry] = useState<QueueEntryInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Parse-commit tick: the raw identity the parse effect last reflected — the
  // S5 gate holds while a settled raw is one render ahead of the parsed entry
  // (converged recovery: bounce must not fire before the parse lands).
  // SCHEDULING ASSUMPTION (KG-C, R4-K — pinned by LM.S5-recovery-converged as
  // tripwire): TanStack notifies via a macrotask (notifyManager), and refetch()
  // never rejects (query-core attaches promise.catch(noop)), so the parse
  // commit can never lag more than one commit behind the settled raw, and the
  // stamp window in LiveMatchmaking can never starve the S5 bounce.
  const [entryRawAtCommit, setEntryRawAtCommit] = useState<unknown>(null);

  useEffect(() => {
    if (!address || !entryRaw || readError) {
      setEntry(null);
      setEntryRawAtCommit(entryRaw ?? null);
      setError(readError ? 'No se pudo leer la entrada en la cola.' : null);
      return;
    }

    try {
      // viem decodes a struct return as a named object; accept both shapes so a
      // viem output-shape change fails loudly in tests, not silently parsing undefineds.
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
      setEntryRawAtCommit(entryRaw);
      setError(null);
    } catch {
      setEntry(null);
      setEntryRawAtCommit(entryRaw);
      setError('Formato de entrada inválido.');
    }
  }, [address, entryRaw, readError]);

  // Refetch when a queue event for this player lands. Both events can be
  // emitted by another tab (or the permissionless releaseExpiredEntry). wagmi
  // decodes the logs before the callback, so the player is read straight off
  // `args`; a full decode failure arrives without a player and is skipped.
  // Memoized: inline identities recreated the filter per render (QE.18).
  const refetchIfMine = useCallback(
    (logs: { args?: { player?: `0x${string}` } }[]) => {
      if (!address) return;
      for (const log of logs) {
        const player = log.args?.player;
        if (player !== undefined && player.toLowerCase() === address.toLowerCase()) {
          void refetch();
          return;
        }
      }
    },
    [address, refetch],
  );

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: QUEUE_EVENT_FRAGMENTS,
    eventName: 'QueueEntered',
    chainId: CHAIN_ID,
    onLogs: refetchIfMine,
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: QUEUE_EVENT_FRAGMENTS,
    eventName: 'QueueLeft',
    chainId: CHAIN_ID,
    onLogs: refetchIfMine,
  });

  return {
    entry: entry ?? null,
    // Raw read result (pre-parse), plus entryRawAtCommit (the parse-commit
    // tick): between a settling read and the parse commit, `entry` still
    // holds the previous state — bouncing on that render would evict a
    // player whose fresh read just arrived live (R2-M1 race).
    entryRaw: entryRaw ?? null,
    entryRawAtCommit,
    error,
    isLoading: readLoading,
    /** True while any entry revalidation is in flight (incl. cached reads). */
    isFetching: readFetching,
    /** Query-scoped: a read has answered for this key since last invalidation. */
    settled: readSettled,
    refetch,
  };
}
