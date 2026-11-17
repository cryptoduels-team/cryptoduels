'use client';

import { VAULT_QUEUE_WRITE_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import { useReducer, useRef } from 'react';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseQueueError } from './errors';

/**
 * The one write flow every queue action shares: sign, wait for the receipt,
 * reset on success, map the revert otherwise.
 *
 * Extracted from useEnterQueue and useLeaveQueue: the same 21 lines in two
 * hooks was a clone the DRY gate refused, and the shared version is the one
 * place a change to the flow (timeout, receipt handling) has to land.
 */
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

/** Build one step machine for one queue write.
 *
 * `buildArgs` receives nothing: the caller closes over their arguments. `value`
 * carries RON for the writes that forward it to the coordinator.
 */
export function useQueueWrite(
  fnName: 'enterQueue' | 'leaveQueue' | 'renewEntry',
  buildArgs?: () => readonly unknown[] | readonly [],
) {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const inFlightRef = useRef(false);

  const execute = async () => {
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
        // wagmi narrows args against the fragment overloads; the shared helper
        // serves three write shapes, so the cast stays at this one boundary.
        args: buildArgs ? (buildArgs() as never) : [],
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
  };

  const reset = () => {
    dispatch({ type: 'RESET' });
  };

  const isBusy = state.step === 'signing' || state.step === 'pending';
  const canRetry = state.step === 'failed' || state.step === 'idle';

  return { state, execute, reset, isBusy, canRetry };
}
