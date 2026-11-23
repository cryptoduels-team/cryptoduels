'use client';

import { useCallback, useRef, useState } from 'react';
import { useEnterQueue } from '@/queue/useEnterQueue';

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
 * the route needs to arm the search.
 */
export type MatchmakingEntryPhase = 'idle' | 'signing' | 'waiting' | 'ready' | 'failed' | 'sent';

export function useMatchmakingEntry(gameType: number, tierId: number) {
  const enterQueue = useEnterQueue();
  const [phase, setPhase] = useState<MatchmakingEntryPhase>('idle');
  const entryReadyRef = useRef(false);

  const signEntry = useCallback(async (): Promise<boolean> => {
    if (entryReadyRef.current) return true;
    setPhase('signing');
    const confirmed = await enterQueue.enter(gameType, tierId);
    if (!confirmed) {
      // step is read at resolution time; biome's exhaustive-deps wants it here
      // even though we only read it once — silence with the step snapshot below
      // instead of threading a dep that changes idly every render.
      const step: typeof enterQueue.step = enterQueue.step;
      setPhase(step === 'idle' ? 'failed' : (step as MatchmakingEntryPhase));
      return false;
    }
    entryReadyRef.current = true;
    setPhase('ready');
    return true;
  }, [enterQueue, gameType, tierId]);

  const phaseFromWrite: MatchmakingEntryPhase =
    enterQueue.step === 'signing'
      ? 'signing'
      : enterQueue.step === 'pending'
        ? 'waiting'
        : (enterQueue.step as MatchmakingEntryPhase) === 'failed' || enterQueue.step === 'sent'
          ? enterQueue.step
          : phase;

  return {
    /** True only after the entry receipt confirmed on-chain. */
    entryReady: entryReadyRef.current,
    /** Drives the UI: signing spinner, waiting notice, mapped error. */
    phase: phaseFromWrite,
    error: enterQueue.error,
    txHash: enterQueue.txHash,
    signEntry,
    reset: enterQueue.reset,
  };
}
