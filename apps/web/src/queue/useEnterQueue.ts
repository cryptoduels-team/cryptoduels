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

  // Binds the player's choice to the shared write flow and passes through the
  // outcome: 'confirmed' only when the receipt mined successfully — the caller
  // gates navigation on it, so a rejected or reverted signature stays put.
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
