'use client';

import { useRef } from 'react';
import { useQueueWrite } from './use-queue-write';

/**
 * Enter the on-chain queue (ADR-0036, slice 1).
 *
 * Locks the tier stake into escrow and starts a 10-minute TTL. The transition
 * machine (signing → pending → reset, with mapped reverts) is the shared
 * useQueueWrite; this hook only binds the player's choice to the call.
 */
export function useEnterQueue() {
  const argsRef = useRef<[number, number] | undefined>(undefined);
  const { state, execute, reset, isBusy, canRetry } = useQueueWrite(
    'enterQueue',
    () => argsRef.current ?? [],
  );

  const enter = (gameType: number, tierId: number) => {
    argsRef.current = [gameType, tierId];
    return execute();
  };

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
