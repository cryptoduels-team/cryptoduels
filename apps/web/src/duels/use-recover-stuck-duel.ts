'use client';

import {
  VAULT_DUELS_FRAGMENT,
  VAULT_EXPIRE_DUEL_FRAGMENT,
} from '@cryptoduels/shared/constants/vault-abi';
import { useReducer } from 'react';
import { useBlockNumber, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';

/** DuelStatus.ACTIVE on-chain: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3, EXPIRED=4. */
const STATUS_ACTIVE = 1;

/**
 * The player-facing mirror of the contract's own guard (ADR-0037): a duel is
 * recoverable when it is still ACTIVE past createdBlock + duelExpirationBlocks.
 * Mirroring the check keeps the button honest — it only appears when the call
 * would succeed, and disappears the block after the duel is no longer ACTIVE.
 */
export function useStuckDuel(duelId: bigint | undefined) {
  const enabled = duelId !== undefined && Boolean(VAULT_ADDRESS);

  const duelsQuery = useReadContract({
    address: VAULT_ADDRESS,
    abi: [VAULT_DUELS_FRAGMENT],
    functionName: 'duels',
    args: duelId !== undefined ? [duelId] : undefined,
    chainId: CHAIN_ID,
    query: { enabled },
  });
  const expiryQuery = useReadContract({
    address: VAULT_ADDRESS,
    abi: [
      {
        inputs: [],
        name: 'duelExpirationBlocks',
        outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
        stateMutability: 'view',
        type: 'function',
      },
    ],
    functionName: 'duelExpirationBlocks',
    chainId: CHAIN_ID,
    query: { enabled },
  });
  const blockQuery = useBlockNumber({ chainId: CHAIN_ID });

  const raw = duelsQuery.data as readonly unknown[] | undefined;
  const status = raw !== undefined ? Number(raw[5]) : undefined;
  const createdBlock = raw !== undefined ? BigInt(raw[6] as bigint) : undefined;
  const expiryBlocks =
    expiryQuery.data !== undefined ? BigInt(expiryQuery.data as bigint) : undefined;
  const currentBlock = blockQuery.data;

  const isStuck =
    status === STATUS_ACTIVE &&
    createdBlock !== undefined &&
    createdBlock > 0n &&
    expiryBlocks !== undefined &&
    expiryBlocks > 0n &&
    currentBlock !== undefined &&
    currentBlock >= createdBlock + expiryBlocks;

  return {
    isStuck,
    isLoading: enabled && (duelsQuery.isLoading || expiryQuery.isLoading),
  };
}

// ── Types ──────────────────────────────────────────────────────────────────

export interface RecoveryState {
  step: 'idle' | 'signing' | 'pending' | 'done' | 'failed';
  error: string | null;
  txHash: `0x${string}` | undefined;
}

const INITIAL_STATE: RecoveryState = {
  step: 'idle',
  error: null,
  txHash: undefined,
};

type Action =
  | { type: 'SET_SIGNING' }
  | { type: 'SET_PENDING'; txHash: `0x${string}` }
  | { type: 'SET_DONE'; txHash: `0x${string}` }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'RESET' };

function reducer(state: RecoveryState, action: Action): RecoveryState {
  switch (action.type) {
    case 'SET_SIGNING':
      return { step: 'signing', error: null, txHash: undefined };
    case 'SET_PENDING':
      return { step: 'pending', error: null, txHash: action.txHash };
    case 'SET_DONE':
      return { step: 'done', error: null, txHash: action.txHash };
    case 'SET_FAILED':
      return { step: 'failed', error: action.error, txHash: undefined };
    case 'RESET':
      return INITIAL_STATE;
    default:
      return state;
  }
}

/**
 * The write side of the manual safeguard: the player sends `expireDuel` with
 * their own signature and earns the bounty for triggering the cleanup. Same
 * machine as the queue writes — sign, wait, settle — because it is the same
 * action from the player's side.
 */
export function useRecoverStuckDuel() {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);

  const recover = async (duelId: bigint) => {
    if (!address || !VAULT_ADDRESS || !publicClient) {
      dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
      return;
    }
    dispatch({ type: 'SET_SIGNING' });
    try {
      const txHash = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: [VAULT_EXPIRE_DUEL_FRAGMENT],
        functionName: 'expireDuel',
        args: [duelId],
        chainId: CHAIN_ID,
      });
      dispatch({ type: 'SET_PENDING', txHash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      if (receipt.status !== 'success') {
        dispatch({ type: 'SET_FAILED', error: 'La transacción se revirtió. Inténtalo de nuevo.' });
        return;
      }
      dispatch({ type: 'SET_DONE', txHash });
    } catch {
      dispatch({ type: 'SET_FAILED', error: 'No se pudo recuperar el duelo. Inténtalo de nuevo.' });
    }
  };

  const reset = () => dispatch({ type: 'RESET' });

  const isBusy = state.step === 'signing' || state.step === 'pending';

  return { ...state, recover, reset, isBusy };
}
