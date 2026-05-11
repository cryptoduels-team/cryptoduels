import type { DuelResult } from '@/duels/types';

/**
 * Pure reducer for SkillDuelContent UI state. Extracted to satisfy
 * react-doctor `prefer-useReducer` and to make state transitions
 * unit-testable without React.
 *
 * Scope: the five pieces of state that always move together when the
 * server hands off the skill duel (`phase`, `duelResult`, `playerSide`,
 * `opponentAddr`, `activeDuelId`). The MOCK/PROD bootstrap split lives
 * in `initialSkillDuelState` so the runtime entry-points remain
 * impurity-free (no `IS_MOCK_MODE` read inside React).
 */

export type SkillPhase = 'waiting' | 'playing' | 'result';

export interface SkillDuelState {
  phase: SkillPhase;
  duelResult: DuelResult | null;
  playerSide: 'first' | 'second';
  opponentAddr: `0x${string}`;
  activeDuelId: string;
}

interface MockInit {
  isMockMode: true;
  gameId: number;
  tierId: number;
  mockOpponentAddress: `0x${string}`;
  mockPlayerSide: 'first' | 'second';
}

interface ProdInit {
  isMockMode: false;
  wsDuelId?: string;
  wsOpponent?: `0x${string}`;
  prodSentinel: `0x${string}`;
}

export type InitialSkillDuelInput = MockInit | ProdInit;

export function initialSkillDuelState(input: InitialSkillDuelInput): SkillDuelState {
  if (input.isMockMode) {
    return {
      phase: 'playing',
      duelResult: null,
      playerSide: input.mockPlayerSide,
      opponentAddr: input.mockOpponentAddress,
      activeDuelId: `mock-${input.gameId}-${input.tierId}`,
    };
  }
  return {
    phase: 'waiting',
    duelResult: null,
    playerSide: 'first',
    opponentAddr: input.wsOpponent ?? input.prodSentinel,
    activeDuelId: input.wsDuelId ?? '',
  };
}

export type SkillDuelAction =
  | {
      type: 'GAME_STARTED';
      duelId: string;
      color: 'white' | 'black';
      opponentAddress: `0x${string}`;
    }
  | { type: 'GAME_FINISHED'; duelResult: DuelResult };

export function skillDuelReducer(state: SkillDuelState, action: SkillDuelAction): SkillDuelState {
  switch (action.type) {
    case 'GAME_STARTED':
      // Phase guard: only the `waiting` phase accepts `GAME_STARTED`. A late
      // `chess:game_start` after the game is already playing or finished must
      // not regress phase nor overwrite duelId/side/opponent. UI gates the
      // listener mount and `consumedPendingRef` blocks double-consumption,
      // but a microtask race during unmount could still flush a stale event.
      if (state.phase !== 'waiting') return state;
      return {
        ...state,
        phase: 'playing',
        activeDuelId: action.duelId,
        playerSide: action.color === 'white' ? 'first' : 'second',
        opponentAddr: action.opponentAddress,
      };
    case 'GAME_FINISHED':
      return { ...state, phase: 'result', duelResult: action.duelResult };
    default:
      return state;
  }
}
