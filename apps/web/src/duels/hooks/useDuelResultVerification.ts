'use client';

import * as Sentry from '@sentry/nextjs';
import { useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import {
  type DuelResolvedLog,
  extractAndVerifyDuelLog,
  type VerifiedResult,
} from '@/duels/lib/duel-log-verifier';

export type VerificationState = 'pending' | 'optimistic' | 'verified' | 'mismatch';

/**
 * Cross-validate WS duel result against on-chain DuelResolved event.
 *
 * @security CRITICAL: The on-chain event is the source of truth for funds.
 * The WS message is used for immediate UI feedback (optimistic), but the
 * verified result from the chain is what determines the real outcome.
 *
 * State machine:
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
  const [state, setState] = useState<VerificationState>('pending');
  const [verifiedResult, setVerifiedResult] = useState<VerifiedResult | null>(null);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS && !!duelId,
    onLogs: (logs) => {
      if (!duelId) return;
      const outcome = extractAndVerifyDuelLog(logs as ReadonlyArray<DuelResolvedLog>, duelId, wsWinner);
      if (!outcome) return;
      setVerifiedResult(outcome.verifiedResult);
      setState(outcome.state);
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
      }
    },
  });

  return {
    state,
    verifiedResult,
    /** Set state to optimistic when WS result arrives before chain event */
    markOptimistic: () => setState('optimistic'),
  };
}
