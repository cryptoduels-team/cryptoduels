'use client';

import { useCallback, useRef, useState } from 'react';
import { useEnterQueue } from '@/queue/useEnterQueue';
import { useQueueEntry } from '@/queue/useQueueEntry';

/**
 * Entry signing for the matchmaking route (ADR-0036, T5 follow-up).
 *
 * The pairing commits with `createDuelFromQueue`, which the vault only accepts
 * when BOTH players hold a live on-chain entry (`isReadyFor`). The lobby's
 * QueueSection signs the entry but never announces to Redis; this route
 * announced to Redis but never signed. This hook closes the second half: sign
 * `enterQueue` first, and only after the receipt confirms does the caller send
 * `queue:join` — a pairing against a missing entry reverts in the commit and
 * the pending sweeper silently recycles both players.
 *
 * The entry state machine is the shared `useQueueWrite` (signing → pending →
 * reset/failed with mapped reverts); this hook adds only the confirmed flag
 * the route needs to arm the search. The writer is injectable for the same
 * reason QueueIdleCard takes the hook as a prop: tests assert behavior, not
 * the call graph of our own module.
 */
export type MatchmakingEntryPhase = 'idle' | 'signing' | 'waiting' | 'ready' | 'failed' | 'sent';

export type EnterQueueWriter = Pick<
  ReturnType<typeof useEnterQueue>,
  'enter' | 'step' | 'error' | 'txHash' | 'reset'
>;

export function useMatchmakingEntry(gameType: number, tierId: number, writer?: EnterQueueWriter) {
  // Both hook paths always run — the conditional picks which RESULT to use,
  // never which hook to call (rules of hooks).
  const realQueue = useEnterQueue();
  const entryQueue = writer ?? realQueue;
  const [phase, setPhase] = useState<MatchmakingEntryPhase>('idle');
  const entryReadyRef = useRef(false);

  // An already-live entry reuses its escrow (renewEntry semantics): the vault
  // reverts a second enterQueue for the same player, so the sign step must be
  // skipped when a previous search left an unexpired entry behind.
  const { entry } = useQueueEntry();
  if (entry?.active && !entryReadyRef.current) {
    entryReadyRef.current = true;
  }

  const signEntry = useCallback(async (): Promise<boolean> => {
    if (entryReadyRef.current) return true;
    setPhase('signing');
    const confirmed = await entryQueue.enter(gameType, tierId);
    if (!confirmed) {
      // 'sent' means the write left the wallet unverified — not retryable here.
      setPhase(entryQueue.step === 'idle' ? 'failed' : (entryQueue.step as MatchmakingEntryPhase));
      return false;
    }
    entryReadyRef.current = true;
    setPhase('ready');
    return true;
  }, [entryQueue, gameType, tierId]);

  const phaseFromWrite: MatchmakingEntryPhase =
    entryQueue.step === 'signing'
      ? 'signing'
      : entryQueue.step === 'pending'
        ? 'waiting'
        : entryQueue.step === 'failed' || entryQueue.step === 'sent'
          ? entryQueue.step
          : phase;

  return {
    /** True only after the entry receipt confirmed on-chain. */
    entryReady: entryReadyRef.current,
    /** Drives the UI: signing spinner, waiting notice, mapped error. */
    phase: phaseFromWrite,
    error: entryQueue.error,
    txHash: entryQueue.txHash,
    signEntry,
    reset: entryQueue.reset,
  };
}
