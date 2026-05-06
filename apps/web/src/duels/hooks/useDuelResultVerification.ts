'use client';

import * as Sentry from '@sentry/nextjs';
import { useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import {
  type DuelResolvedLog,
  extractAndVerifyDuelLog,
  type SkipEvent,
  type VerifiedResult,
} from '@/duels/lib/duel-log-verifier';

/**
 * Discriminated state machine for `useDuelResultVerification`.
 *
 * Hoisting state + verifiedResult into a single union makes impossible
 * combinations unrepresentable: `'verified'` and `'mismatch'` ALWAYS carry
 * the chain-truth result; `'pending'` and `'optimistic'` never do. The
 * monotonic transitions (`pending → optimistic → verified|mismatch`) are
 * enforced by the reducer below — once a terminal state is reached, late
 * `onLogs` replays cannot downgrade it.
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
 * @param duelId - The active duel ID to watch. Pass undefined when no duel is active.
 * @param wsWinner - The winner address from the WS message (optimistic).
 */
export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  const [state, setState] = useState<VerificationState>(PENDING);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS && !!duelId,
    onLogs: (logs) => {
      if (!duelId) return;
      // Defensive against `useState` setter being called with a stale closure
      // — read terminal status from the functional update.
      setState((prev) => {
        if (prev.kind === 'verified' || prev.kind === 'mismatch') return prev;
        const outcome = extractAndVerifyDuelLog(
          logs as ReadonlyArray<DuelResolvedLog>,
          duelId,
          wsWinner,
          (skip) => {
            // Sentry breadcrumb on partial-decode at watched duelId — invisible
            // partial decodes were the silent failure F3 in R1.
            if (skip.duelId !== duelId) return;
            Sentry.addBreadcrumb({
              category: 'duel-log-verifier',
              level: 'warning',
              message: `DuelResolved log skipped: ${skip.reason}`,
              data: {
                duelId: skip.duelId.toString(),
                missing: [...skip.missing],
              },
            });
          },
        );
        if (!outcome) return prev;
        if (outcome.state === 'mismatch') {
          Sentry.captureMessage('Duel result mismatch: WS vs on-chain winner', {
            level: 'fatal',
            tags: { security: 'result-mismatch' },
            extra: {
              wsWinner,
              chainWinner: outcome.verifiedResult.winner,
              duelId: duelId.toString(),
            },
          });
          return { kind: 'mismatch', verifiedResult: outcome.verifiedResult };
        }
        return { kind: 'verified', verifiedResult: outcome.verifiedResult };
      });
    },
  });

  return {
    state,
    /**
     * Set state to optimistic when WS result arrives before chain event.
     * Monotonic: only effective from `pending` — terminal states are absorbing.
     */
    markOptimistic: () =>
      setState((prev) => (prev.kind === 'pending' ? OPTIMISTIC : prev)),
  };
}

export type { SkipEvent, VerifiedResult };
