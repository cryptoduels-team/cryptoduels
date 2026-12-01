'use client';

import {
  VAULT_DUEL_CREATED_FRAGMENT,
  VAULT_QUEUE_WRITE_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { useReducer, useRef } from 'react';
import { decodeEventLog, type Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { useWallet } from '@/wallet/context/WalletContext';
import { CREATE_DUEL_TX_SENT_MESSAGE, parseQueueError, TX_REVERTED_MESSAGE } from './errors';
import { isSkillGame } from './skill-classification';

// ── Types ──────────────────────────────────────────────────────────────────

export interface CreateDuelFromQueueState {
  step: 'idle' | 'signing' | 'pending' | 'failed' | 'sent';
  /**
   * Populated on success — the duelId from the `DuelCreated` event. Also the
   * created-vs-sent differentiator: the receipt decode loop keeps it to decide
   * between SET_CREATED (duel exists) and SET_SENT (unverifiable here).
   */
  duelId: bigint | undefined;
  error: string | null;
  txHash: Hash | undefined;
}

const INITIAL_STATE: CreateDuelFromQueueState = {
  step: 'idle',
  duelId: undefined,
  error: null,
  txHash: undefined,
};

type Action =
  | { type: 'SET_SIGNING' }
  | { type: 'SET_PENDING'; txHash: Hash }
  | { type: 'SET_CREATED'; duelId: bigint }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'SET_SENT'; txHash: Hash }
  | { type: 'RESET' };

function reducer(state: CreateDuelFromQueueState, action: Action): CreateDuelFromQueueState {
  switch (action.type) {
    case 'SET_SIGNING':
      return { ...state, step: 'signing', error: null, txHash: undefined };
    case 'SET_PENDING':
      return { ...state, step: 'pending', error: null, txHash: action.txHash };
    case 'SET_CREATED':
      return { ...state, step: 'idle', duelId: action.duelId, error: null };
    case 'SET_FAILED':
      // Keep the hash when one exists: a reverted tx is still on-chain and
      // the player may want the explorer link to verify the revert.
      return { ...state, step: 'failed', error: action.error };
    case 'SET_SENT':
      // The tx was sent but its outcome could not be verified here: keep the
      // hash so the player can verify it on-chain, and do not offer a retry —
      // the duel likely exists and a second call reverts (NotReady).
      return {
        ...state,
        step: 'sent',
        error: CREATE_DUEL_TX_SENT_MESSAGE,
        txHash: action.txHash,
      };
    case 'RESET':
      return INITIAL_STATE;
    default:
      return state;
  }
}

// ── Hook ───────────────────────────────────────────────────────────────────

interface CreateArgs {
  p1: `0x${string}`;
  p2: `0x${string}`;
  gameType: number;
  tierId: number;
}

export function useCreateDuelFromQueue() {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const inFlightRef = useRef(false);

  /**
   * Create a duel from the on-chain queue.
   *
   * Both players must be waiting for the same tier and game type. The first
   * call wins; a second call reverts with `NotReady`.
   *
   * For chance games the caller pays the VRF fee via `msg.value`. For skill
   * games `msg.value` is 0n. The fee is read fresh at signing time to avoid
   * stale pricing.
   */
  const create = async (args: CreateArgs) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    if (!address || !VAULT_ADDRESS || !publicClient) {
      dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
      inFlightRef.current = false;
      return;
    }

    const isSkill = isSkillGame(args.gameType);

    // Read the VRF fee at signing time — if the fee changed, sending a
    // stale amount underpays and the coordinator caps the fulfiller's
    // payment at what was sent, shifting the shortfall. For skill games
    // we send 0n regardless.
    let value = isSkill ? 0n : undefined;
    if (!isSkill) {
      try {
        const fresh = (await publicClient.readContract({
          address: VAULT_ADDRESS,
          abi: VAULT_READ_FRAGMENTS,
          functionName: 'vrfFeeFallback',
        })) as bigint;
        value = fresh > 0n ? fresh : 0n;
      } catch {
        dispatch({
          type: 'SET_FAILED',
          error: 'No se pudo comprobar la comisión de azar. Inténtalo de nuevo.',
        });
        inFlightRef.current = false;
        return;
      }
    }

    let txHash: Hash | undefined;
    try {
      dispatch({ type: 'SET_SIGNING' });
      txHash = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: VAULT_QUEUE_WRITE_FRAGMENTS,
        functionName: 'createDuelFromQueue',
        args: [args.p1, args.p2, args.gameType, args.tierId],
        chainId: CHAIN_ID,
        value,
      });
      dispatch({ type: 'SET_PENDING', txHash });

      // Bounded (RECEIPT_WAIT_TIMEOUT_MS): a tx dropped from the mempool must
      // not pin the flow forever — the timeout throws into the catch below,
      // which lands in 'sent' (hash preserved, in-flight lock released,
      // explorer link offered).
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
        timeout: RECEIPT_WAIT_TIMEOUT_MS,
      });

      // waitForTransactionReceipt RESOLVES for a mined-but-reverted tx: a
      // revert means no duel exists and the fee is refunded, so a retry is
      // safe — report it as a retryable failure, never as "sent".
      if (receipt.status !== 'success') {
        dispatch({ type: 'SET_FAILED', error: TX_REVERTED_MESSAGE });
        return;
      }

      // Parse the DuelCreated event from the receipt: the worker's WS
      // notification can race past, so the duelId comes from our own tx.
      let duelId: bigint | undefined;
      for (const log of receipt.logs) {
        try {
          const parsed = decodeEventLog({
            abi: [VAULT_DUEL_CREATED_FRAGMENT],
            data: log.data,
            topics: log.topics,
          });
          if (parsed.eventName === 'DuelCreated') {
            const a = parsed.args as unknown as { duelId: bigint };
            duelId = a.duelId;
            break;
          }
        } catch {
          // Not a DuelCreated event — skip.
        }
      }

      if (duelId === undefined) {
        // The tx confirmed but no DuelCreated could be read: the duel likely
        // exists on-chain and the WS match:found will navigate the player.
        dispatch({ type: 'SET_SENT', txHash });
        return;
      }

      dispatch({ type: 'SET_CREATED', duelId });
    } catch (err) {
      // A throw after the hash exists means the tx was sent (the VRF fee is
      // paid): the receipt wait failed, not the write — do not offer a retry,
      // it would revert (NotReady). Pre-send failures have no hash yet.
      dispatch(
        txHash === undefined
          ? { type: 'SET_FAILED', error: parseQueueError(err) }
          : { type: 'SET_SENT', txHash },
      );
    } finally {
      inFlightRef.current = false;
    }
  };

  const reset = () => {
    dispatch({ type: 'RESET' });
  };

  const isBusy = state.step === 'signing' || state.step === 'pending';

  return {
    ...state,
    create,
    reset,
    isBusy,
    canRetry: state.step === 'failed' || state.step === 'idle',
  };
}
