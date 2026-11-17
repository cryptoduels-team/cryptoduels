'use client';

import { useQueueWrite } from './use-queue-write';

/**
 * Leave the queue or renew a live entry (ADR-0036, slice 1).
 *
 * `leaveQueue` returns the stake immediately, pause or not - a pause must never
 * trap a player's money. `renewEntry` extends the TTL. Both share the one write
 * machine in useQueueWrite; this hook exposes them as two state machines so a
 * failed leave does not tint a later renew.
 */
export function useLeaveQueue() {
  const leave = useQueueWrite('leaveQueue');
  return {
    step: leave.state.step,
    error: leave.state.error,
    txHash: leave.state.txHash,
    execute: leave.execute,
    reset: leave.reset,
    isBusy: leave.isBusy,
    canRetry: leave.canRetry,
  };
}

export function useRenewEntry() {
  const renew = useQueueWrite('renewEntry');
  return {
    step: renew.state.step,
    error: renew.state.error,
    txHash: renew.state.txHash,
    execute: renew.execute,
    reset: renew.reset,
    isBusy: renew.isBusy,
    canRetry: renew.canRetry,
  };
}
