'use client';

import {
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef } from 'react';
import type { ContractFunctionArgs, Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { useWallet } from '@/wallet/context/WalletContext';
import { invalidateContractRead } from '@/wallet/lib/invalidate-contract';
import { parseQueueError, QUEUE_TX_SENT_MESSAGE, TX_REVERTED_MESSAGE } from './errors';

export type QueueWriteFnName = 'enterQueue' | 'leaveQueue' | 'renewEntry';

/**
 * The observable outcome of one queue write.
 *
 * `execute` had no return value on purpose when the flow's only consumer was
 * the `state` machine below (TxStatusNotice renders it). That stopped holding
 * the moment the lobby door (handleSearch) had to navigate ONLY after a
 * confirmed entry: `execute` resolved on every path, so a rejected or reverted
 * signature still triggered navigation. The outcome is now the contract:
 * 'confirmed' = receipt mined successfully; 'failed' = no usable write landed
 * (pre-send rejection, revert, missing wallet/RPC); 'sent' = the write left
 * the wallet but its confirmation could not be verified (receipt timeout).
 */
export type QueueWriteOutcome = 'confirmed' | 'failed' | 'sent';

/**
 * Delay before invalidating the entry read after a confirmed write: the Ronin
 * public RPC has a ~3s read-after-write lag, so an immediate refetch would
 * serve the stale value again (same constant useDepositFlow uses).
 */
const RPC_CACHE_DELAY_MS = 4_000;

/**
 * sessionStorage key stamped on a CONFIRMED enterQueue receipt; /matchmaking's
 * S5 bounce predicate trusts it over a lagging zero read (the receipt proved
 * otherwise moments earlier) — trusting the read evicted players who just
 * paid into a bounce-leave-rejoin loop. Same tab/origin, survives navigation.
 *
 * Lifecycle map (KG-F, R4-K — the full stamp contract in one place):
 *   write  — useQueueWrite execute() on a CONFIRMED enterQueue receipt (only)
 *   read   — LiveMatchmaking S5 predicate (entryConfirmedRecently) + recovery
 *            scheduling (entryGraceRemainingMs); both share readStampMs
 *   clear  — handleCancel AND unmount cleanup (real leaves); the match-found
 *            exit (countdown → /duel) deliberately leaves it: the duel consumes
 *            the entry on-chain and a fresh signature re-stamps, so the residue
 *            is bounded by the same 30s window
 */
export const ENTRY_CONFIRMED_AT_KEY = 'cryptoduels:entryConfirmedAt';

/** Grace window: 30s ≈ a handful of RPC heads behind the signature block. */
const ENTRY_CONFIRMED_GRACE_MS = 30_000;

/** Stamp the confirmation; single call site is execute()'s confirmed branch. */
function stampEntryConfirmed(now: number = Date.now()): void {
  try {
    sessionStorage.setItem(ENTRY_CONFIRMED_AT_KEY, String(now));
  } catch {
    // Storage may be unavailable (privacy mode): best-effort — without the stamp the pre-fix bounce behavior returns.
  }
}

/** Shared parse: stamp epoch ms or null (absent/malformed/unreadable). */
function readStampMs(now: number = Date.now()): number | null {
  try {
    const raw = sessionStorage.getItem(ENTRY_CONFIRMED_AT_KEY);
    if (raw === null) return null;
    const at = Number(raw);
    // Clock skew (future stamp) is treated as absent — a backdated system
    // clock must never manufacture grace. Both readers share this guard.
    if (!Number.isFinite(at) || at > now) return null;
    return at;
  } catch {
    return null;
  }
}

export function entryConfirmedRecently(now: number = Date.now()): boolean {
  const at = readStampMs(now);
  return at !== null && now - at < ENTRY_CONFIRMED_GRACE_MS;
}

/** Milliseconds left in the grace window (>= 0); 0 when absent/expired. */
export function entryGraceRemainingMs(now: number = Date.now()): number {
  const at = readStampMs(now);
  if (at === null) return 0;
  return Math.max(ENTRY_CONFIRMED_GRACE_MS - (now - at), 0);
}

/** Clear the stamp (a real leave). No-op when absent. */
export function clearEntryConfirmed(): void {
  try {
    sessionStorage.removeItem(ENTRY_CONFIRMED_AT_KEY);
  } catch {
    // Best-effort, same as the stamp.
  }
}

/**
 * The args of one queue write, typed straight from the shared fragments.
 * `execute` takes them as parameters, so a wrong arg count is a compile error
 * and an empty-args send before the caller's setup is structurally impossible.
 *
 * `Extract` makes the type distributive over `FnName`: viem 2.57's
 * `ContractFunctionArgs` is non-distributive, and a union of unresolved names
 * falls back to `unknown`, which a rest parameter rejects.
 */
type QueueWriteArgs<FnName extends QueueWriteFnName> = Extract<
  ContractFunctionArgs<typeof VAULT_QUEUE_WRITE_FRAGMENTS, 'nonpayable' | 'payable', FnName>,
  readonly unknown[]
>;

/**
 * The one write flow every queue action shares: sign, wait for the receipt,
 * reset on success, map the revert otherwise.
 *
 * Extracted from useEnterQueue and useLeaveQueue: the same 21 lines in two
 * hooks was a clone the DRY gate refused, and the shared version is the one
 * place a change to the flow (timeout, receipt handling) has to land.
 */
export interface QueueWriteState {
  step: 'idle' | 'signing' | 'pending' | 'failed' | 'sent';
  error: string | null;
  txHash: `0x${string}` | undefined;
}

const INITIAL_STATE: QueueWriteState = {
  step: 'idle',
  error: null,
  txHash: undefined,
};

type Action =
  | { type: 'SET_SIGNING' }
  | { type: 'SET_PENDING'; txHash: Hash }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'SET_SENT'; txHash: Hash }
  | { type: 'RESET' };

function reducer(state: QueueWriteState, action: Action): QueueWriteState {
  switch (action.type) {
    case 'SET_SIGNING':
      // Clear the previous attempt's hash: a pre-send failure's explorer link must not point at an earlier reverted tx.
      return { ...state, step: 'signing', error: null, txHash: undefined };
    case 'SET_PENDING':
      return { ...state, step: 'pending', error: null, txHash: action.txHash };
    case 'SET_FAILED':
      // Keep the hash when one exists: a reverted tx is still on-chain and
      // the player may want the explorer link to verify the revert.
      return { ...state, step: 'failed', error: action.error };
    case 'SET_SENT':
      // The write left the wallet but its confirmation could not be verified:
      // keep the hash so the player can verify it on-chain, and do not offer
      // a retry — if the write confirmed, a second call reverts.
      return { ...state, step: 'sent', error: QUEUE_TX_SENT_MESSAGE, txHash: action.txHash };
    case 'RESET':
      return INITIAL_STATE;
    default:
      return state;
  }
}

/** Build one step machine for one queue write.
 *
 * The caller passes its args to `execute` at call time (typed per function
 * name from the shared fragments): no deferred buildArgs, no ref round-trip.
 */
export function useQueueWrite<FnName extends QueueWriteFnName>(fnName: FnName) {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const inFlightRef = useRef(false);

  // Pending post-write invalidation timers, cleared on unmount so a discarded
  // write machine never invalidates the entry read (useDepositFlow pattern).
  const pendingInvalidations = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    return () => {
      for (const timer of pendingInvalidations.current) {
        clearTimeout(timer);
      }
    };
  }, []);

  /**
   * Invalidate the queueEntryOf read once past the RPC read cache.
   *
   * R1a (PR #1768 residual, R4-K): a confirmed write changes queueEntryOf
   * on-chain, but useQueueEntry only watches QueueEntered/QueueLeft — a renew
   * (QueueRenewed) left the entry read glued to the stale snapshot (frozen
   * countdown, stale `active` for the S5 gate). The receipt confirmation is
   * the only signal this machine has, so the read is invalidated here.
   */
  const scheduleEntryInvalidation = (playerAddress: `0x${string}`) => {
    const timer = setTimeout(() => {
      // Self-removal: the array holds only still-pending timers, so the
      // unmount cleanup stays exactly the pending set (R3 senior gate).
      pendingInvalidations.current = pendingInvalidations.current.filter((t) => t !== timer);
      void invalidateContractRead(
        queryClient,
        {
          address: VAULT_ADDRESS,
          abi: VAULT_QUEUE_READ_FRAGMENTS,
          functionName: 'queueEntryOf',
          args: [playerAddress],
          chainId: CHAIN_ID,
        },
        { refetchType: 'active' },
      );
    }, RPC_CACHE_DELAY_MS);
    pendingInvalidations.current.push(timer);
  };

  // The state machine below is the UI's view; the RETURN value is the door's
  // view — the caller (the lobby's handleSearch) gates navigation on it.
  const execute = async (...args: QueueWriteArgs<FnName>): Promise<QueueWriteOutcome> => {
    if (inFlightRef.current) return 'failed';
    inFlightRef.current = true;

    if (!address || !VAULT_ADDRESS || !publicClient) {
      dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
      inFlightRef.current = false;
      return 'failed';
    }

    // wagmi 2.19 infers the per-function args from a LITERAL function name;
    // an unresolved generic name resolves to the union of all three (plus
    // createDuelFromQueue), so each branch names its function and its exact
    // tuple. One precise assertion at this one boundary, never `as never`.
    const send = (): Promise<Hash> => {
      switch (fnName) {
        case 'enterQueue':
          return writeContractAsync({
            address: VAULT_ADDRESS,
            abi: VAULT_QUEUE_WRITE_FRAGMENTS,
            functionName: 'enterQueue',
            args: args as [number, number],
            chainId: CHAIN_ID,
          });
        case 'leaveQueue':
          return writeContractAsync({
            address: VAULT_ADDRESS,
            abi: VAULT_QUEUE_WRITE_FRAGMENTS,
            functionName: 'leaveQueue',
            args: [],
            chainId: CHAIN_ID,
          });
        case 'renewEntry':
          return writeContractAsync({
            address: VAULT_ADDRESS,
            abi: VAULT_QUEUE_WRITE_FRAGMENTS,
            functionName: 'renewEntry',
            args: [],
            chainId: CHAIN_ID,
          });
      }
    };

    let txHash: Hash | undefined;
    try {
      dispatch({ type: 'SET_SIGNING' });
      txHash = await send();
      dispatch({ type: 'SET_PENDING', txHash });
      // Bounded like useCreateDuelFromQueue (RECEIPT_WAIT_TIMEOUT_MS): a
      // dropped tx must not pin the flow — the timeout throws into the catch,
      // landing in 'sent'.
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: RECEIPT_WAIT_TIMEOUT_MS,
      });
      // waitForTransactionReceipt RESOLVES for a mined-but-reverted tx: a
      // revert is a failure (the write did not land), and resetting would
      // swallow the mapped error hint.
      if (receipt.status !== 'success') {
        dispatch({ type: 'SET_FAILED', error: TX_REVERTED_MESSAGE });
        return 'failed';
      }
      dispatch({ type: 'RESET' });
      scheduleEntryInvalidation(address);
      // Receipt outranks the read: stamp the moment so /matchmaking's S5 gate
      // holds the player while the (node-balanced) RPC read catches up.
      // enterQueue only — a leaveQueue/renewEntry receipt says nothing about
      // a live entry.
      if (fnName === 'enterQueue') stampEntryConfirmed();
      return 'confirmed';
    } catch (err) {
      // A throw after the hash exists means the write left the wallet: the
      // confirmation failed to verify, not the write itself (it may still
      // confirm on-chain), so a retry is not offered.
      const outcome: QueueWriteOutcome = txHash === undefined ? 'failed' : 'sent';
      dispatch(
        txHash === undefined
          ? { type: 'SET_FAILED', error: parseQueueError(err) }
          : { type: 'SET_SENT', txHash },
      );
      return outcome;
    } finally {
      inFlightRef.current = false;
    }
  };

  const reset = () => {
    dispatch({ type: 'RESET' });
  };

  const isBusy = state.step === 'signing' || state.step === 'pending';
  const canRetry = state.step === 'failed' || state.step === 'idle';

  return { state, execute, reset, isBusy, canRetry };
}
