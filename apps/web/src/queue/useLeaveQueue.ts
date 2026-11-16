'use client';

import { VAULT_QUEUE_WRITE_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import { useCallback, useReducer, useRef } from 'react';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseQueueError } from './errors';

// ── Types ──────────────────────────────────────────────────────────────────

export interface QueueWriteState {
  step: 'idle' | 'signing' | 'pending' | 'failed';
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
  | { type: 'SET_PENDING'; txHash: `0x${string}` }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'RESET' };

function reducer(state: QueueWriteState, action: Action): QueueWriteState {
  switch (action.type) {
    case 'SET_SIGNING':
      return { ...state, step: 'signing', error: null };
    case 'SET_PENDING':
      return { ...state, step: 'pending', error: null, txHash: action.txHash };
    case 'SET_FAILED':
      return { ...state, step: 'failed', error: action.error, txHash: undefined };
    case 'RESET':
      return INITIAL_STATE;
    default:
      return state;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function useQueueWrite(fnName: 'leaveQueue' | 'renewEntry') {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const inFlightRef = useRef(false);

  const execute = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    if (!address || !VAULT_ADDRESS || !publicClient) {
      dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
      inFlightRef.current = false;
      return;
    }

    try {
      dispatch({ type: 'SET_SIGNING' });
      const txHash = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: VAULT_QUEUE_WRITE_FRAGMENTS,
        functionName: fnName,
        args: [],
        chainId: CHAIN_ID,
      });
      dispatch({ type: 'SET_PENDING', txHash });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      dispatch({ type: 'RESET' });
    } catch (err) {
      dispatch({ type: 'SET_FAILED', error: parseQueueError(err) });
    } finally {
      inFlightRef.current = false;
    }
  }, [address, fnName, publicClient, writeContractAsync]);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const isBusy = state.step === 'signing' || state.step === 'pending';

  return {
    ...state,
    execute,
    reset,
    isBusy,
    canRetry: state.step === 'failed' || state.step === 'idle',
  };
}

// ── Exports ────────────────────────────────────────────────────────────────

/** Leave the queue. Returns the stake to the balance. Never pausable. */
export function useLeaveQueue() {
  return useQueueWrite('leaveQueue');
}

/**
 * Renew the entry TTL (10 min from now).
 *
 * A queued player may renew at any time; this is useful when the UI shows
 * a "Renew" button in the last 2 minutes before expiry.
 */
export function useRenewEntry() {
  return useQueueWrite('renewEntry');
}
