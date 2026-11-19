'use client';

import { useEffect, useRef } from 'react';
import { isAddressEqual } from 'viem';
import type { VerificationState } from '@/duels/lib/duel-verification-state';
import { trackEvent } from '@/shared/lib/analytics';
import { notify } from '@/shared/lib/toast';

/**
 * Post-verification side effects for `useDuelResultVerification`.
 *
 * Split out of `useDuelResultVerification` so that hook stays about the
 * chain-truth state machine and this module owns the two reactions that fire
 * once terminal states land: the `duel_resolved` analytics event and the
 * grv-06 mismatch alert. Both are read-only observers of the state — they
 * never transition it, so consuming this hook does not change the machine's
 * monotonicity contract.
 */
export function useDuelVerificationEffects({
  duelId,
  state,
  accountAddress,
}: {
  duelId: bigint | undefined;
  state: VerificationState;
  accountAddress: `0x${string}` | null;
}) {
  // Analytics dedupe ref: prevents firing `duel_resolved` more than once per
  // duelId, even when StrictMode double-invokes the callback or the polling
  // path races with the watch-event path.
  const firedResolvedRef = useRef(false);

  // Per-duel reset of the dedupe ref: a new duel id is a new subject, not a
  // render-derived value. Declared before the analytics effect below so the
  // reset runs first in the same commit, matching the main hook's reset
  // ordering (R3-01).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only `duelId` resets the ref
  useEffect(() => {
    firedResolvedRef.current = false;
  }, [duelId]);

  // Analytics: fire `duel_resolved` exactly once when the chain-verified
  // result lands (watch path or polling path). Fired on `verified`, NOT on
  // `finalized`: `verified` already means an on-chain DuelResolved log was
  // decoded and cross-checked, and a player who leaves before the safe block
  // passes would otherwise never be counted. `outcome` compares the chain
  // winner with the connected account locally; no address is ever tracked.
  useEffect(() => {
    if (state.kind !== 'verified' || firedResolvedRef.current) return;
    firedResolvedRef.current = true;
    const outcome = accountAddress
      ? isAddressEqual(state.verifiedResult.winner, accountAddress)
        ? 'win'
        : 'loss'
      : undefined;
    trackEvent('duel_resolved', {
      gameType: state.verifiedResult.gameType,
      ...(outcome !== undefined && { outcome }),
    });
  }, [state, accountAddress]);

  // ── grv-06: mismatch alert (once per session per duelId) ─────────────────
  useEffect(() => {
    if (state.kind !== 'mismatch' || !duelId) return;

    const key = `mismatch-alerted:${duelId}`;
    if (sessionStorage.getItem(key)) return; // already fired this session

    sessionStorage.setItem(key, 'true');

    const winner = state.kind === 'mismatch' ? state.verifiedResult.winner : undefined;

    // Privacy: analytics is a third-party processor and a wallet address is
    // personal data, so this event carries only the duel id. The two addresses
    // used to be sent here; they add nothing the event does not already say, and
    // the identities belong in our own logs, not in a third party's.
    trackEvent('duel_mismatch', { duelId: duelId.toString() });

    notify('Resultado no coincide', {
      description: `El resultado en la blockchain (ganador: ${winner?.slice(0, 10)}…) no coincide con la predicción del servidor. Se muestra el resultado confirmado en la blockchain.`,
      type: 'error',
    });
  }, [state, duelId]);
}
