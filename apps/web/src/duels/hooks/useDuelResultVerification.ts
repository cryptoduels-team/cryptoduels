'use client';

import * as Sentry from '@sentry/nextjs';
import { useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

export type VerificationState = 'pending' | 'optimistic' | 'verified' | 'mismatch';

interface VerifiedResult {
  winner: `0x${string}`;
  prize: bigint;
  seed: bigint;
  gameType: number;
}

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
      for (const log of logs) {
        if (log.args.duelId === duelId) {
          const { winner, prize, seed, gameType } = log.args;
          if (!winner || prize === undefined || seed === undefined || gameType === undefined) {
            continue;
          }
          const result: VerifiedResult = { winner, prize, seed, gameType };
          setVerifiedResult(result);

          // Cross-validate against WS result
          if (wsWinner && result.winner.toLowerCase() !== wsWinner.toLowerCase()) {
            setState('mismatch');
            Sentry.captureMessage('Duel result mismatch: WS vs on-chain winner', {
              level: 'fatal',
              tags: { security: 'result-mismatch' },
              extra: {
                wsWinner,
                chainWinner: result.winner,
                duelId: duelId?.toString(),
              },
            });
          } else {
            setState('verified');
          }
          break;
        }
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
