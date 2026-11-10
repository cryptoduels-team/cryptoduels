'use client';

import { useCallback, useReducer, useRef } from 'react';
import { decodeEventLog, type Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseIntentError } from './errors';
import type { IntentStep } from './machine';
import { isSkillGameFromSnapshot } from './skill-classification';
import { VAULT_INTENT_ABI, VAULT_INTENT_CREATED_EVENT_FRAGMENT } from './vault-abi';

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Full state shape for the create-intent flow.
 *
 * Mirrors the deposit flow pattern: a reducer over a pure transition map,
 * with the hook layer handling I/O around dispatch calls.
 */
export interface CreateDuelIntentState {
  step: IntentStep;
  /** Populated on success — the intent ID returned by the chain event. */
  intentId: bigint | undefined;
  /** When the intent expires (block.timestamp + 60s). Populated on `open`. */
  expiresAt: bigint | undefined;
  /** Human-readable error from the contract revert. */
  error: string | null;
  /** Transaction hash while pending/confirming. */
  txHash: Hash | undefined;
}

/** Initial state — idle with no data. */
const INITIAL_STATE: CreateDuelIntentState = {
  step: 'idle',
  intentId: undefined,
  expiresAt: undefined,
  error: null,
  txHash: undefined,
};

// ── Reducer ────────────────────────────────────────────────────────────────

type IntentAction =
  | { type: 'SET_SIGNING'; txHash?: Hash }
  | { type: 'SET_PENDING'; txHash: Hash }
  | { type: 'SET_OPEN'; intentId: bigint; expiresAt: bigint }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'RESET' };

function reducer(state: CreateDuelIntentState, action: IntentAction): CreateDuelIntentState {
  switch (action.type) {
    case 'SET_SIGNING':
      return {
        ...state,
        step: 'signing',
        error: null,
        txHash: action.txHash,
      };
    case 'SET_PENDING':
      return {
        ...state,
        step: 'pending',
        error: null,
        txHash: action.txHash,
      };
    case 'SET_OPEN':
      return {
        ...state,
        step: 'open',
        intentId: action.intentId,
        expiresAt: action.expiresAt,
        error: null,
      };
    case 'SET_FAILED':
      return {
        ...state,
        step: 'failed',
        error: action.error,
      };
    case 'RESET':
      return { ...INITIAL_STATE };
    default:
      return state;
  }
}

// ── Hook ───────────────────────────────────────────────────────────────────

export function useCreateDuelIntent() {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);

  // Guard against concurrent calls — two rapid clicks could start two txs.
  const inFlightRef = useRef(false);

  /**
   * Create a duel intent on-chain.
   *
   * For chance games (CoinFlip, Dice, HigherLower, RockPaperScissors) the
   * `value` is the VRF fee read from the vault. For skill games (Chess, Pong)
   * `value` is 0n — the chain reverts with `RonNotAcceptedForSkillGames`
   * if RON is sent.
   *
   * After the transaction confirms, the hook parses the `DuelIntentCreated`
   * event to extract the intentId and expiresAt — these are the source of
   * truth, never assumed.
   */
  const create = useCallback(
    async (gameType: number, tierId: number, vrfFee: bigint) => {
      // Concurrency guard.
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      if (!address || !VAULT_ADDRESS || !publicClient) {
        dispatch({ type: 'RESET' });
        dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
        inFlightRef.current = false;
        return;
      }

      // Determine the value: skill games send 0n, chance games send vrfFee.
      // The intent does not exist yet, so there is nothing frozen to read: this is
      // the one place the local list is still the only answer available client side.
      const isSkillGame = isSkillGameFromSnapshot(0, gameType);
      const value = isSkillGame ? 0n : vrfFee;

      try {
        // Step 1 — request user signature.
        dispatch({ type: 'SET_SIGNING', txHash: undefined });
        const txHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: VAULT_INTENT_ABI,
          functionName: 'createDuelIntent',
          args: [gameType, tierId],
          chainId: CHAIN_ID,
          value,
        });
        dispatch({ type: 'SET_PENDING', txHash });

        // Step 2 — wait for confirmation.
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

        // Step 3 — parse the DuelIntentCreated event from logs.
        let intentId: bigint | undefined;
        let expiresAt: bigint | undefined;

        for (const log of receipt.logs) {
          try {
            const parsed = decodeEventLog({
              abi: [VAULT_INTENT_CREATED_EVENT_FRAGMENT],
              data: log.data,
              topics: log.topics,
            });
            if (parsed.eventName === 'DuelIntentCreated') {
              const args = parsed.args as unknown as {
                intentId: bigint;
                expiresAt: bigint;
              };
              intentId = args.intentId;
              expiresAt = args.expiresAt;
              break;
            }
          } catch {
            // Not a DuelIntentCreated event — skip.
          }
        }

        if (intentId === undefined || expiresAt === undefined) {
          // Event not found in receipt — could be ABI mismatch.
          dispatch({
            type: 'SET_FAILED',
            error: 'No se pudo leer el intent de la transacción. Inténtalo de nuevo.',
          });
          return;
        }

        dispatch({
          type: 'SET_OPEN',
          intentId,
          expiresAt,
        });
      } catch (err) {
        dispatch({ type: 'SET_FAILED', error: parseIntentError(err) });
      } finally {
        inFlightRef.current = false;
      }
    },
    [address, publicClient, writeContractAsync],
  );

  /** Reset the flow back to idle. */
  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  /**
   * Check if the hook is busy (mid-transaction).
   * Mirrors the BUSY_STEPS pattern from useDepositFlow.
   */
  const isBusy = ['signing', 'pending'].includes(state.step);

  return {
    ...state,
    create,
    reset,
    isBusy,
    canRetry: state.step === 'failed' || state.step === 'idle',
  };
}
