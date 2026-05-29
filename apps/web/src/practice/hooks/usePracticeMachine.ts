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
 *  - `actions` is stabilised via a lazy-init `useRef` so its identity is
 *    constant across renders. `dispatch` from `useReducer` is guaranteed
 *    stable by React, so each closure inside `actions` keeps working with
 *    the same dispatch reference forever. This is what allows consumers to
 *    list `actions.<method>` in their `useEffect` dependency arrays without
 *    triggering re-renders or needing `biome-ignore` suppressions.
 *  - `useRef` is not "manual memoization" — it is React's primitive for
 *    stable mutable references, and is therefore CLAUDE.md-compliant even
 *    in projects that ban `useMemo`/`useCallback`.
 *  - No wallet, wagmi, WebSocket, or contract imports allowed here.
 */

import { useReducer, useRef } from 'react';
import {
  gameOver,
  practiceReducer,
  resolveInstantGame,
  restart,
  selectGame,
} from '@/practice/practiceReducer';
import type { PracticeGameId, PracticeResult, PracticeState } from '@/practice/types';
import { cryptoRandomByte } from '@/shared/lib/random';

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

/**
 * Initial state declared as a typed constant so `useReducer` infers `state` as
 * `PracticeState` (not `PracticeState | undefined`). React 19's `useReducer`
 * overloads can otherwise widen the state to include `undefined` when the
 * initial value is an inline object literal of a discriminated-union variant.
 */
const INITIAL_STATE: PracticeState = { phase: 'choosing' };

export function usePracticeMachine(): PracticeMachine {
  const [state, dispatch] = useReducer(practiceReducer, INITIAL_STATE);

  // Build `actions` exactly once. `dispatch` is stable by React contract,
  // so the closures captured on first render keep dispatching to the same
  // reducer forever — no useMemo/useCallback needed.
  const actionsRef = useRef<PracticeMachineActions | null>(null);
  if (actionsRef.current === null) {
    actionsRef.current = {
      selectGame: (gameId) => dispatch(selectGame(gameId)),
      /**
       * Generates a fresh seed outside the reducer (keeps reducer pure) then
       * dispatches the RESOLVE_INSTANT action with the seed attached.
       */
      resolveInstantGame: () => dispatch(resolveInstantGame(buildSeed())),
      gameOver: (result) => dispatch(gameOver(result)),
      restart: () => dispatch(restart()),
    };
  }

  // react-doctor-disable-next-line react-hooks-js/refs -- lazy-init return: actionsRef null-guarded and initialized once above; returns the now-stable value
  return { state, actions: actionsRef.current };
}
