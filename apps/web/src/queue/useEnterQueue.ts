'use client';

import { useQueueWrite } from './use-queue-write';

/**
 * Enter the on-chain queue (ADR-0036, slice 1).
 *
 * Locks the tier stake into escrow and starts a 10-minute TTL. The transition
 * machine (signing → pending → reset, with mapped reverts) is the shared
 * useQueueWrite; this hook only binds the player's choice to the call. The
 * args travel to execute as parameters, typed from the shared fragments —
 * a ref round-trip could have sent [] if execute ran before the choice.
 */
export function useEnterQueue() {
  const { state, execute, reset, isBusy, canRetry } = useQueueWrite('enterQueue');

  // Forwards the receipt confirmation: the matchmaking entry gates the WS
  // join on it (ADR-0036 T5 follow-up).
  const enter = (gameType: number, tierId: number) => execute(gameType, tierId);

  return {
    step: state.step,
    error: state.error,
    txHash: state.txHash,
    enter,
    reset,
    isBusy,
    canRetry,
  };
}
