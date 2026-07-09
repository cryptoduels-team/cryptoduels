'use client';

import { useEffect } from 'react';
import { formatUnits } from 'viem';
import { useDuelResultVerification } from '../hooks/useDuelResultVerification';

interface Props {
  duelId: bigint;
  wsWinner?: `0x${string}`;
  playerAddress: `0x${string}`;
  onCancelDuel?: () => void;
}

/**
 * UI component that wraps `useDuelResultVerification` and displays
 * the verification state to the player.
 *
 * @security CRITICAL: Prize amount is ONLY shown when state === 'verified' or 'finalized'.
 * Never show fund amounts from WS alone — the chain is the source of truth.
 *
 * Accessibility:
 * - `role="status" aria-live="polite"` on wrapper — screen reader announces updates
 * - `role="alert"` on mismatch — urgent announcement
 * - Cancel button only shown during PENDING state
 */
export function DuelResultVerifier({ duelId, wsWinner, playerAddress, onCancelDuel }: Props) {
  const { state, markOptimistic } = useDuelResultVerification(duelId, wsWinner);
  const isWinner = state.kind === 'verified' || state.kind === 'finalized'
    ? state.verifiedResult.winner.toLowerCase() === playerAddress.toLowerCase()
    : false;

  // Mark optimistic when component mounts with a wsWinner but state is still pending
  // biome-ignore lint/correctness/useExhaustiveDependencies: markOptimistic is stable
  useEffect(() => {
    if (state.kind === 'pending' && wsWinner) {
      markOptimistic();
    }
  }, [state.kind, wsWinner, markOptimistic]);

  return (
    <div role="status" aria-live="polite">
      {state.kind === 'pending' && <p>Resolviendo duelo...</p>}

      {state.kind === 'optimistic' && (
        <p>
          Resultado provisional —{' '}
          <span aria-label="verificando en blockchain">verificando...</span>
        </p>
      )}

      {state.kind === 'verified' && (
        <div>
          <span aria-label="Resultado verificado en blockchain">Verificado on-chain</span>
          {isWinner && (
            <p className="tabular-nums">Ganaste {formatUnits(state.verifiedResult.prize, 6)} USDC</p>
          )}
        </div>
      )}

      {state.kind === 'finalized' && (
        <div>
          <span aria-label="Resultado finalizado en blockchain">Finalizado</span>
          {isWinner && (
            <p className="tabular-nums">Ganaste {formatUnits(state.verifiedResult.prize, 6)} USDC</p>
          )}
        </div>
      )}

      {state.kind === 'mismatch' && (
        <div role="alert">
          <strong>Discrepancia detectada</strong>
          <p>El resultado on-chain prevalece. Funds siguen al ganador real.</p>
          {isWinner && (
            <p className="tabular-nums">Ganaste {formatUnits(state.verifiedResult.prize, 6)} USDC</p>
          )}
        </div>
      )}

      {onCancelDuel && state.kind === 'pending' && (
        <button onClick={onCancelDuel}>Cancelar duelo</button>
      )}
    </div>
  );
}
