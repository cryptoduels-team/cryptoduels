'use client';

import { VAULT_QUEUE_WRITE_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import { useReducer, useRef } from 'react';
import type { ContractFunctionArgs, Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseQueueError, QUEUE_TX_SENT_MESSAGE, TX_REVERTED_MESSAGE } from './errors';

export type QueueWriteFnName = 'enterQueue' | 'leaveQueue' | 'renewEntry';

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
      // Clear any previous attempt's hash: a pre-send failure's explorer link
      // must not point at a reverted tx from an earlier attempt.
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
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const inFlightRef = useRef(false);

  // Returns whether the write confirmed. Existing callers ignore the return;
  // the matchmaking entry gates the WS join on it (ADR-0036 T5 follow-up).
  const execute = async (...args: QueueWriteArgs<FnName>): Promise<boolean> => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;

    if (!address || !VAULT_ADDRESS || !publicClient) {
      dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
      inFlightRef.current = false;
      return false;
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
        return false;
      }
      dispatch({ type: 'RESET' });
      return true;
    } catch (err) {
      // A throw after the hash exists means the write left the wallet: the
      // confirmation failed to verify, not the write itself (it may still
      // confirm on-chain), so a retry is not offered.
      dispatch(
        txHash === undefined
          ? { type: 'SET_FAILED', error: parseQueueError(err) }
          : { type: 'SET_SENT', txHash },
      );
      return false;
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
