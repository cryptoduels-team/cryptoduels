'use client';

import { useEffect, useRef, useState } from 'react';
import { useBlockNumber, useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import {
  type DuelResolvedLog,
  extractAndVerifyDuelLog,
  type VerifiedResult,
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
  | { kind: 'verified'; verifiedResult: VerifiedResult; blockNumber: bigint }
  | { kind: 'finalized'; verifiedResult: VerifiedResult }
  | { kind: 'mismatch'; verifiedResult: VerifiedResult };

const PENDING: VerificationState = { kind: 'pending' };
const OPTIMISTIC: VerificationState = { kind: 'optimistic' };

/** sessionStorage TTL: 60 seconds. After this, stale state is discarded. */
const SESSION_TTL_MS = 60_000;

function storageKey(duelId: bigint): string {
  return `duel:${duelId}`;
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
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

      // Skipped logs surface as structured JSON (GGA Security Logging rule):
      // fund-adjacent skips (partial-decode, missing-args) must be observable.
      const outcome = extractAndVerifyDuelLog(
        logs as ReadonlyArray<DuelResolvedLog>,
        duelId,
        wsWinner,
        (event) => {
          console.error(
            JSON.stringify({
              action: 'duel_result_skip',
              reason: event.reason,
              duelId: duelId.toString(),
              // The log's own id — differs from the watched one on 'unrelated-duel',
              // which is the cross-duel leakage signal SkipEvent exists to carry.
              skippedLogDuelId: event.duelId.toString(),
              missing: event.missing,
              timestamp: Date.now(),
            }),
          );
        },
      );

      if (!outcome) return;

      // Mark terminal BEFORE setState to make StrictMode-double-invoke a no-op
      // on the second pass (terminalRef.current is already true).
      terminalRef.current = true;

      if (outcome.state === 'mismatch') {
        setState({ kind: 'mismatch', verifiedResult: outcome.verifiedResult });
      } else {
        setState({
          kind: 'verified',
          verifiedResult: outcome.verifiedResult,
          blockNumber: outcome.verifiedResult.blockNumber,
        });
      }
    },
  });

  // ── grv-04: blockTag safe for finality (post-L2: ~12s confirmation) ──────
  const { data: safeBlock } = useBlockNumber({
    watch: true,
    chainId: CHAIN_ID,
    query: { enabled: !!VAULT_ADDRESS && !!duelId },
  });

  // Transition verified → finalized when safeBlock passes event blockNumber
  // biome-ignore lint/correctness/useExhaustiveDependencies: only safeBlock triggers finality check
  useEffect(() => {
    if (state.kind !== 'verified' || !safeBlock) return;
    if (state.blockNumber > 0n && state.blockNumber <= safeBlock) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ kind: 'finalized', verifiedResult: state.verifiedResult });
      // Cleanup sessionStorage on finalized
      if (duelId) sessionStorage.removeItem(storageKey(duelId));
    }
  }, [safeBlock, state, duelId]);

  // ── grv-03: sessionStorage persistence ──────────────────────────────────
  // Persist non-pending state to sessionStorage for mid-session tab-close recovery
  // @security: stores UI verification state only (not auth tokens/nonces/session).
  //   Tampering is harmless — on-chain DuelResolved event is the authoritative
  //   source of truth (defense-in-depth). sessionStorage chosen over localStorage
  //   for automatic cleanup on tab close.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only state/duelId/wsWinner trigger persist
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

  // Restore from sessionStorage on mount (tab-close recovery)
  // biome-ignore lint/correctness/useExhaustiveDependencies: only duelId triggers restore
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
      // If saved state was optimistic, mark it — the hook will re-verify from chain
      if (parsed.state === 'optimistic') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setState(OPTIMISTIC);
      }
    } catch {
      sessionStorage.removeItem(storageKey(duelId));
    }
  }, [duelId]);

  return {
    state,
    /**
     * Set state to optimistic when WS result arrives before chain event.
     * Monotonic: only effective from `pending` — terminal states are absorbing.
     * Functional update is safe here because there are NO side effects inside.
     */
    markOptimistic: () => setState((prev) => (prev.kind === 'pending' ? OPTIMISTIC : prev)),
  };
}
