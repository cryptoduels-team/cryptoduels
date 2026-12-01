'use client';

import {
  VAULT_DUELS_FRAGMENT,
  VAULT_EXPIRE_DUEL_FRAGMENT,
} from '@cryptoduels/shared/constants/vault-abi';
import { useReducer } from 'react';
import { useBlockNumber, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { parseDuelError, TX_REVERTED_MESSAGE } from '@/queue/errors';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { useWallet } from '@/wallet/context/WalletContext';

/** DuelStatus.ACTIVE on-chain: NONE=0, ACTIVE=1, RESOLVED=2, CANCELLED=3, EXPIRED=4. */
const STATUS_ACTIVE = 1;

/**
 * Named indices into the `duels(uint256)` return tuple, mirroring the field
 * order of VAULT_DUELS_FRAGMENT. Magic `raw[5]` access was how this hook read
 * status and createdBlock before R1 of the #1720 review — readable, but the
 * field names travel with the ABI so a reorder is caught by review instead of
 * silently misreading on-chain state.
 */
const DUEL_FIELD = {
  PLAYER1: 0,
  PLAYER2: 1,
  AMOUNT: 2,
  GAME_TYPE: 3,
  TIER: 4,
  STATUS: 5,
  CREATED_BLOCK: 6,
} as const;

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
  const status = raw !== undefined ? Number(raw[DUEL_FIELD.STATUS]) : undefined;
  const createdBlock =
    raw !== undefined ? BigInt(raw[DUEL_FIELD.CREATED_BLOCK] as bigint) : undefined;
  const expiryBlocks = expiryQuery.data !== undefined ? BigInt(expiryQuery.data) : undefined;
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
      // Keep the hash when one exists — the same convention as the queue
      // write machines: a reverted (or sent-but-unverified) tx is on-chain
      // and the player may want the explorer link to verify it. Honest here
      // because a retry is safe: a duplicate expireDuel reverts 'not
      // expired' if the first one confirmed.
      return { step: 'failed', error: action.error, txHash: state.txHash };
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
      // Bounded (RECEIPT_WAIT_TIMEOUT_MS): a tx dropped from the mempool must
      // not pin the flow. The timeout throws into the catch → SET_FAILED with
      // the hash kept, which is honest: the tx may still confirm, and a
      // duplicate expireDuel is safe (the second reverts 'not expired').
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: RECEIPT_WAIT_TIMEOUT_MS,
      });
      if (receipt.status !== 'success') {
        dispatch({ type: 'SET_FAILED', error: TX_REVERTED_MESSAGE });
        return;
      }
      dispatch({ type: 'SET_DONE', txHash });
    } catch (err) {
      // Same convention as the queue write machine: one error-mapping module,
      // so wallet cancellation and on-chain reverts read differently.
      dispatch({ type: 'SET_FAILED', error: parseDuelError(err) });
    }
  };

  const reset = () => dispatch({ type: 'RESET' });

  const isBusy = state.step === 'signing' || state.step === 'pending';

  return { ...state, recover, reset, isBusy };
}
