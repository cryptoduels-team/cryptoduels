'use client';

/**
 * usePracticeMachine.ts — React hook wrapping the pure practice reducer.
 *
 * This is the only file in the practice domain that uses React.
 * All logic lives in practiceReducer.ts (pure, framework-agnostic).
 *
 * Design notes:
 *  - useMemo/useCallback are intentionally omitted — React Compiler handles
 *    memoization automatically (project convention).
 *  - No wallet, wagmi, WebSocket, or contract imports allowed here.
 */

import { useReducer } from 'react';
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

export function usePracticeMachine(): PracticeMachine {
  const [state, dispatch] = useReducer(practiceReducer, { phase: 'choosing' });

  const actions: PracticeMachineActions = {
    selectGame: (gameId) => dispatch(selectGame(gameId)),
    resolveInstantGame: () => dispatch(resolveInstantGame()),
    gameOver: (result) => dispatch(gameOver(result)),
    restart: () => dispatch(restart()),
  };

  return { state, actions };
}
