'use client';

import { useEffect, useRef, useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import {
  type DuelResolvedLog,
  extractAndVerifyDuelLog,
  type VerifiedResult,
  type SkipEvent,
} from '@/duels/lib/duel-log-verifier';

/**
 * Discriminated state machine for `useDuelResultVerification`.
 *
 * Hoisting state + verifiedResult into a single union makes impossible
 * combinations unrepresentable: `'verified'` and `'mismatch'` ALWAYS carry
 * the chain-truth result; `'pending'` and `'optimistic'` never do. The
 * monotonic transitions (`pending → optimistic → verified|mismatch`) are
 * enforced by the terminal-ref guard below — once a terminal state is
 * reached, late `onLogs` replays cannot downgrade it.
 *
 * @security CRITICAL: terminal monotonicity prevents a `'mismatch'` →
 *   `'verified'` silent downgrade after a websocket reconnect or chain
 *   reorg replays a benign matching log.
 */
export type VerificationState =
  | { kind: 'pending' }
  | { kind: 'optimistic' }
  | { kind: 'verified'; verifiedResult: VerifiedResult }
  | { kind: 'mismatch'; verifiedResult: VerifiedResult };

const PENDING: VerificationState = { kind: 'pending' };
const OPTIMISTIC: VerificationState = { kind: 'optimistic' };

/**
 * Structured skip-logger for DuelResolved events that don't match the watched duel.
 * Uses console.info (not error) — expected filtering events, not anomalies.
 */
function onSkipEvent(event: SkipEvent): void {
  console.info(
    JSON.stringify({
      action: 'grv:duel_resolved_skip',
      reason: event.reason,
      watchedDuelId: event.duelId.toString(),
      missing: event.missing,
    }),
  );
}

/**
 * Cross-validate WS duel result against on-chain DuelResolved event.
 *
 * @security CRITICAL: The on-chain event is the source of truth for funds.
 * The WS message is used for immediate UI feedback (optimistic), but the
 * verified result from the chain is what determines the real outcome.
 *
 * State machine (monotonic — terminal states are absorbing):
 *   pending -> optimistic (WS result received) -> verified (chain confirms)
 *   pending -> optimistic (WS result received) -> mismatch (chain disagrees)
 *
 * The terminal guard uses a `useRef` so monotonicity survives even when
 * StrictMode double-invokes the callback.
 *
 * @param duelId - The active duel ID to watch. Pass undefined when no duel is active.
 * @param wsWinner - The winner address from the WS message (optimistic).
 */
export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  const [state, setState] = useState<VerificationState>(PENDING);
  // Terminal-state guard outside React render — prevents late `onLogs` from
  // regressing terminal state when StrictMode double-invokes the callback.
  const terminalRef = useRef(false);

  // Reset state machine when `duelId` changes (R3-01 cross-model fix).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only `duelId` resets the machine
  useEffect(() => {
    terminalRef.current = false;
    // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change, react-hooks-js/set-state-in-effect -- this effect also resets an imperative ref (terminalRef), which cannot run during render (Rules of React); not convertible to render-time state adjustment. Critical R3-01 reset.
    setState(PENDING);
  }, [duelId]);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS && !!duelId,
    onLogs: (logs) => {
      if (!duelId) return;
      if (terminalRef.current) return;

      const outcome = extractAndVerifyDuelLog(
        logs as ReadonlyArray<DuelResolvedLog>,
        duelId,
        wsWinner,
        onSkipEvent,
      );

      if (!outcome) return;

      // Mark terminal BEFORE setState to make StrictMode-double-invoke a no-op
      // on the second pass (terminalRef.current is already true).
      terminalRef.current = true;

      if (outcome.state === 'mismatch') {
        setState({ kind: 'mismatch', verifiedResult: outcome.verifiedResult });
      } else {
        setState({ kind: 'verified', verifiedResult: outcome.verifiedResult });
      }
    },
  });

  return {
    state,
    /**
     * Set state to optimistic when WS result arrives before chain event.
     * Monotonic: only effective from `pending` — terminal states are absorbing.
     * Functional update is safe here because there are NO side effects inside.
     */
    markOptimistic: () =>
      setState((prev) => (prev.kind === 'pending' ? OPTIMISTIC : prev)),
  };
}
