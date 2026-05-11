import { type CoinSide, GameType } from '@cryptoduels/shared/src/types/duel';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';

/**
 * Pure reducer for LiveDuelContent UI state. Extracted to satisfy
 * react-doctor `prefer-useReducer` and to make state transitions
 * unit-testable without React.
 *
 * Scope: only the four pieces of state that transition together
 * (`phase`, `result`, `gameResult`, `playerChoice`). Random-but-immutable
 * values like `isChooser` stay outside the reducer because they never
 * change and therefore don't benefit from being grouped.
 */

export interface LiveDuelState {
  phase: DuelPhase;
  result: DuelResult | null;
  gameResult: GameResult | null;
  playerChoice: CoinSide | null;
}

export interface InitialLiveDuelInput {
  gameId: number | null;
  /**
   * For non-chooser CoinFlip duels: pre-computed random choice + phase=resolving.
   * Bundling this into the initial state avoids a mount-effect dispatch (which
   * was triggering react-doctor `no-set-state-in-effect` + a 1-frame flash of
   * the choosing UI before the dispatch landed).
   */
  nonChooserCoinFlipChoice?: CoinSide;
}

export function initialLiveDuelState(input: InitialLiveDuelInput): LiveDuelState {
  const initialPhase =
    input.gameId === GameType.COIN_FLIP
      ? input.nonChooserCoinFlipChoice !== undefined
        ? 'resolving'
        : 'choosing'
      : 'resolving';
  return {
    phase: initialPhase,
    result: null,
    gameResult: null,
    playerChoice: input.nonChooserCoinFlipChoice ?? null,
  };
}

export type LiveDuelAction =
  | { type: 'CHOICE_MADE'; choice: CoinSide }
  | { type: 'RESOLVED_WITH_ANIMATION'; result: DuelResult; gameResult: GameResult }
  | { type: 'RESOLVED_NO_ANIMATION'; result: DuelResult }
  | { type: 'ANIMATION_COMPLETED' };

export function liveDuelReducer(state: LiveDuelState, action: LiveDuelAction): LiveDuelState {
  switch (action.type) {
    case 'CHOICE_MADE':
      // Phase guard: a late dispatch after the duel has already advanced
      // (resolving/animating/result) must not regress phase or overwrite a
      // recorded choice. UI gates the CoinFlipChoice component to `choosing`
      // already; this is defense-in-depth in case the gate ever fails.
      if (state.phase !== 'choosing') return state;
      return { ...state, phase: 'resolving', playerChoice: action.choice };
    case 'RESOLVED_WITH_ANIMATION':
      return {
        ...state,
        phase: 'animating',
        result: action.result,
        gameResult: action.gameResult,
      };
    case 'RESOLVED_NO_ANIMATION':
      // Explicit `gameResult: null` defends against latent races: if a future
      // retry-after-error path dispatches RESOLVED_WITH_ANIMATION then this
      // action on the same instance, stale gameResult must not leak into
      // the result view.
      return { ...state, phase: 'result', result: action.result, gameResult: null };
    case 'ANIMATION_COMPLETED':
      return { ...state, phase: 'result' };
    default:
      return state;
  }
}
