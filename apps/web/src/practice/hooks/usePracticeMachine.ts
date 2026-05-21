'use client';

/**
 * usePracticeMachine.ts — React hook wrapping the pure practice reducer.
 *
 * This is the only file in the practice domain that uses React AND the only
 * place where entropy (cryptoRandomByte) is generated. The reducer itself
 * is kept fully pure — it never calls cryptoRandomByte. Instead, this hook
 * builds the seed here and passes it via the RESOLVE_INSTANT action payload.
 *
 * Design notes:
 *  - useMemo/useCallback are intentionally omitted — React Compiler handles
 *    memoization automatically (project convention).
 *  - No wallet, wagmi, WebSocket, or contract imports allowed here.
 */

import { useReducer } from 'react';
import { cryptoRandomByte } from '@/shared/lib/random';
import {
  gameOver,
  practiceReducer,
  restart,
  resolveInstantGame,
  selectGame,
} from '@/practice/practiceReducer';
import type { PracticeGameId, PracticeResult, PracticeState } from '@/practice/types';

export interface PracticeMachineActions {
  selectGame: (gameId: PracticeGameId) => void;
  resolveInstantGame: () => void;
  gameOver: (result: PracticeResult) => void;
  restart: () => void;
}

export interface PracticeMachine {
  state: PracticeState;
  actions: PracticeMachineActions;
}

/**
 * Build a 32-bit bigint seed from 4 crypto-random bytes.
 * Bit layout mirrors the resolver contracts: byte0 = bits 0-7, etc.
 * Lives in the hook (not the reducer) to preserve reducer purity.
 */
function buildSeed(): bigint {
  const b0 = BigInt(cryptoRandomByte());
  const b1 = BigInt(cryptoRandomByte());
  const b2 = BigInt(cryptoRandomByte());
  const b3 = BigInt(cryptoRandomByte());
  return b0 | (b1 << 8n) | (b2 << 16n) | (b3 << 24n);
}

export function usePracticeMachine(): PracticeMachine {
  const [state, dispatch] = useReducer(practiceReducer, { phase: 'choosing' });

  const actions: PracticeMachineActions = {
    selectGame: (gameId) => dispatch(selectGame(gameId)),
    /**
     * Generates a fresh seed outside the reducer (keeps reducer pure) then
     * dispatches the RESOLVE_INSTANT action with the seed attached.
     */
    resolveInstantGame: () => dispatch(resolveInstantGame(buildSeed())),
    gameOver: (result) => dispatch(gameOver(result)),
    restart: () => dispatch(restart()),
  };

  return { state, actions };
}
