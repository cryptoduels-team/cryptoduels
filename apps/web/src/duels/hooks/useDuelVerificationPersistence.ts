'use client';

/**
 * sessionStorage persistence for the duel-result verification state.
 *
 * Split out of `useDuelResultVerification` so that hook stays about the chain
 * and this module about surviving a tab close. Both halves are cheap: a write on
 * every state change and one restore on mount.
 *
 * @security stores UI verification state only (not auth tokens, nonces or
 *   session). Tampering is harmless: the on-chain `DuelResolved` event is the
 *   authoritative source, so this is defense-in-depth. sessionStorage over
 *   localStorage so the value dies with the tab.
 */
import { useEffect } from 'react';
import { OPTIMISTIC, type VerificationState } from '@/duels/lib/duel-verification-state';

/** sessionStorage TTL: 60 seconds. After this, stale state is discarded. */
const SESSION_TTL_MS = 60_000;

function storageKey(duelId: bigint): string {
  return `duel:${duelId}`;
}

/** Drop the persisted state for one duel (terminal states, or a stale entry). */
export function clearPersistedVerificationState(duelId: bigint): void {
  sessionStorage.removeItem(storageKey(duelId));
}

/** Persist the state so a mid-session tab close can be recovered. */
export function usePersistVerificationState({
  duelId,
  state,
  wsWinner,
}: {
  duelId: bigint | undefined;
  state: VerificationState;
  wsWinner: string | undefined;
}): void {
  useEffect(() => {
    if (!duelId) return;
    if (state.kind === 'pending') return;
    sessionStorage.setItem(
      storageKey(duelId),
      JSON.stringify({
        duelId: duelId.toString(),
        state: state.kind,
        wsWinner,
        timestamp: Date.now(),
      }),
    );
    // Cleanup on terminal states (verified, mismatch, finalized)
    if (state.kind === 'verified' || state.kind === 'mismatch' || state.kind === 'finalized') {
      sessionStorage.removeItem(storageKey(duelId));
    }
  }, [state, duelId, wsWinner]);
}

/**
 * Restore an `optimistic` state saved before the tab closed, so the hook
 * re-verifies against the chain instead of falling back to `pending`.
 */
export function useRestoreVerificationState(
  duelId: bigint | undefined,
  setState: (state: VerificationState) => void,
): void {
  useEffect(() => {
    if (!duelId) return;
    const saved = sessionStorage.getItem(storageKey(duelId));
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      if (Date.now() - parsed.timestamp > SESSION_TTL_MS) {
        sessionStorage.removeItem(storageKey(duelId));
        return;
      }
      if (parsed.state === 'optimistic') {
        // Restoring is the point of this effect: the saved state is the input, not a
        // reaction to a render. There is no render-time value to derive it from.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restore-on-mount is the intent
        setState(OPTIMISTIC);
      }
    } catch {
      sessionStorage.removeItem(storageKey(duelId));
    }
  }, [duelId, setState]);
}
