'use client';

import { VAULT_READ_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import { useCallback, useReducer, useRef } from 'react';
import { decodeEventLog, type Hash } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseIntentError } from './errors';
import type { IntentStep } from './machine';
import { isSkillGameFromSnapshot } from './skill-classification';
import { VAULT_DUEL_CREATED_FRAGMENT, VAULT_INTENT_ABI } from './vault-abi';

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Full state shape for the join-intent flow.
 *
 * Mirrors `CreateDuelIntentState` so the UI can share `PlayerDuelPanel`
 * (or a sibling join panel) without type gymnastics.
 */
export interface JoinIntentState {
  step: IntentStep;
  /** Populated on success — the duelId from the `DuelCreated` event. */
  duelId: bigint | undefined;
  /** When the intent expires (from the read). Populated on `open`. */
  expiresAt: bigint | undefined;
  /** Human-readable error from the contract revert. */
  error: string | null;
  /** Transaction hash while pending/confirming. */
  txHash: Hash | undefined;
}

/** Initial state — idle with no data. */
const INITIAL_STATE: JoinIntentState = {
  step: 'idle',
  duelId: undefined,
  expiresAt: undefined,
  error: null,
  txHash: undefined,
};

// ── Reducer ────────────────────────────────────────────────────────────────

type JoinAction =
  | { type: 'SET_SIGNING'; txHash?: Hash }
  | { type: 'SET_PENDING'; txHash: Hash }
  | { type: 'SET_OPEN'; duelId: bigint; expiresAt: bigint }
  | { type: 'SET_FAILED'; error: string }
  | { type: 'RESET' };

function reducer(state: JoinIntentState, action: JoinAction): JoinIntentState {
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
        duelId: action.duelId,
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

export function useJoinIntent(intentId: bigint | undefined, vrfFee: bigint | undefined) {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);

  const inFlightRef = useRef(false);

  /**
   * Join an open duel intent on-chain.
   *
   * Validates the intent exists, is open, is not expired, and is not owned
   * by the connected player *before* sending a transaction — so no chain
   * call is made when we would revert anyway.
   *
   * For chance games (CoinFlip, Dice, HigherLower, RockPaperScissors) the
   * `value` is the VRF fee. For skill games (Chess, Pong) `value` is 0n.
   *
   * After confirmation, the hook parses the `DuelCreated` event (canonical
   * signal: "you are in a duel") and the `DuelIntentConsumed` event.
   */
  const join = useCallback(
    async (intent: {
      player1: `0x${string}`;
      amount: bigint;
      expiresAt: bigint;
      tier: number;
      gameType: number;
      open: boolean;
      /** Frozen classification from the intent: 0 = legacy, 1 = chance, 2 = skill. */
      skillAtCreation?: number;
    }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      if (!address || !VAULT_ADDRESS || !publicClient || intentId === undefined) {
        dispatch({ type: 'RESET' });
        dispatch({ type: 'SET_FAILED', error: 'Billetera no conectada o RPC no disponible.' });
        inFlightRef.current = false;
        return;
      }

      // Pre-conditions — these revert on-chain too, but we catch them
      // client-side so the user sees a clear message without burning gas.
      if (!intent.open) {
        dispatch({
          type: 'SET_FAILED',
          error: 'Este intent ya no está abierto.',
        });
        inFlightRef.current = false;
        return;
      }

      const now = BigInt(Math.floor(Date.now() / 1000));
      if (now >= intent.expiresAt) {
        dispatch({
          type: 'SET_FAILED',
          error: 'Este intent ya expiró.',
        });
        inFlightRef.current = false;
        return;
      }

      if (address.toLowerCase() === intent.player1.toLowerCase()) {
        dispatch({
          type: 'SET_FAILED',
          error: 'No puedes unirte a tu propio intent.',
        });
        inFlightRef.current = false;
        return;
      }

      // Determine the value: skill games send 0n, chance games send vrfFee.
      const isSkillGame = isSkillGameFromSnapshot(intent.skillAtCreation ?? 0, intent.gameType);
      if (!isSkillGame && vrfFee === undefined) {
        // The fee could not be read, so there is no honest amount to send. Sending
        // 0 reverts on chain and guessing overpays; refuse and say why instead.
        dispatch({
          type: 'SET_FAILED',
          error: 'No se pudo leer la comisión de azar. Recarga la página e inténtalo de nuevo.',
        });
        inFlightRef.current = false;
        return;
      }
      // The price on screen can be a minute old; the amount signed must be the
      // one the chain charges now. Underpaying does not revert — the coordinator
      // caps the fulfiller's payment at what was paid — so a stale low price
      // shifts the shortfall onto the platform's keeper. Read it at signing time.
      let value = isSkillGame ? 0n : (vrfFee as bigint);
      if (!isSkillGame && publicClient) {
        try {
          const fresh = (await publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: VAULT_READ_FRAGMENTS,
            functionName: 'vrfFeeFallback',
          })) as bigint;
          if (fresh > 0n) value = fresh;
        } catch {
          // Refusing is the only honest option. Falling back to the displayed
          // fee underpay if governance raised the price, and the shortfall does
          // not vanish: the coordinator caps the fulfiller at what was paid, so
          // the platform's keeper eats it. The player agreed to pay this price,
          // so the player retries instead.
          dispatch({
            type: 'SET_FAILED',
            error: 'No se pudo comprobar la comisión de azar. Inténtalo de nuevo.',
          });
          inFlightRef.current = false;
          return;
        }
      }

      try {
        // Step 1 — request user signature.
        dispatch({ type: 'SET_SIGNING', txHash: undefined });
        const txHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: VAULT_INTENT_ABI,
          functionName: 'joinDuel',
          args: [intentId],
          chainId: CHAIN_ID,
          value,
        });
        dispatch({ type: 'SET_PENDING', txHash });

        // Step 2 — wait for confirmation.
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

        // Step 3 — parse the DuelCreated event from logs.
        let duelId: bigint | undefined;

        for (const log of receipt.logs) {
          try {
            const parsed = decodeEventLog({
              abi: [VAULT_DUEL_CREATED_FRAGMENT],
              data: log.data,
              topics: log.topics,
            });
            if (parsed.eventName === 'DuelCreated') {
              const args = parsed.args as unknown as {
                duelId: bigint;
              };
              duelId = args.duelId;
              break;
            }
          } catch {
            // Not a DuelCreated event — skip.
          }
        }

        if (duelId === undefined) {
          dispatch({
            type: 'SET_FAILED',
            error: 'No se pudo procesar el resultado. Inténtalo de nuevo.',
          });
          return;
        }

        dispatch({
          type: 'SET_OPEN',
          duelId,
          expiresAt: intent.expiresAt,
        });
      } catch (err) {
        dispatch({ type: 'SET_FAILED', error: parseIntentError(err) });
      } finally {
        inFlightRef.current = false;
      }
    },
    [address, publicClient, intentId, vrfFee, writeContractAsync],
  );

  /** Reset the flow back to idle. */
  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  /** Whether the hook is busy (mid-transaction). */
  const isBusy = ['signing', 'pending'].includes(state.step);

  return {
    ...state,
    join,
    reset,
    isBusy,
    canRetry: state.step === 'failed' || state.step === 'idle',
  };
}
