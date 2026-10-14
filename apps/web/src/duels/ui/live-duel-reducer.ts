import type { DuelCancelReason, DuelPhase, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';

/**
 * Pure reducer for LiveDuelContent UI state. Extracted to satisfy
 * react-doctor `prefer-useReducer` and to make state transitions
 * unit-testable without React.
 *
 * Scope: only the four pieces of state that transition together
 * (`phase`, `result`, `gameResult`, `cancelReason`).
 */

export interface LiveDuelState {
  phase: DuelPhase;
  result: DuelResult | null;
  gameResult: GameResult | null;
  /** Set when the duel is force-cancelled (Duel Reaper / on-chain emergency); null otherwise. */
  cancelReason: DuelCancelReason | null;
}

export interface InitialLiveDuelInput {
  gameId: number | null;
}

export function initialLiveDuelState(_input: InitialLiveDuelInput): LiveDuelState {
  // All VRF games (CoinFlip, Dice, HigherLower) start directly in the
  // resolving phase — the seed is assigned on-chain before resolution,
  // so there is no pre-VRF choice window for the player.
  return {
    phase: 'resolving',
    result: null,
    gameResult: null,
    cancelReason: null,
  };
}

export type LiveDuelAction =
  | { type: 'RESOLVED_WITH_ANIMATION'; result: DuelResult; gameResult: GameResult }
  | { type: 'RESOLVED_NO_ANIMATION'; result: DuelResult }
  | { type: 'ANIMATION_COMPLETED' }
  | { type: 'ENTER_VERIFYING' }
  | { type: 'FORCE_CANCELLED'; reason: DuelCancelReason };

/** Phases past which a force-cancel must be ignored — the on-chain result already won. */
const TERMINAL_PHASES: ReadonlySet<DuelPhase> = new Set<DuelPhase>(['animating', 'result']);

export function liveDuelReducer(state: LiveDuelState, action: LiveDuelAction): LiveDuelState {
  switch (action.type) {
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
    case 'ENTER_VERIFYING':
      // Only transition from 'resolving' → 'verifying'.
      // Once we're in a terminal phase or already verifying, ignore.
      if (
        TERMINAL_PHASES.has(state.phase) ||
        state.phase === 'verifying' ||
        state.phase === 'cancelled'
      )
        return state;
      return { ...state, phase: 'verifying' };
    case 'FORCE_CANCELLED':
      // The on-chain duel was cancelled (Duel Reaper emergencyCancel, or a
      // contract-level cancel) and the escrow refunded. Guards:
      // 1. Once we've reached `animating`/`result`, the on-chain RESOLVED
      //    already won the race against the cancel — ignore it (the contract
      //    enforces RESOLVED and CANCELLED are mutually exclusive on-chain).
      // 2. Idempotent: a duel already `cancelled` keeps its first reason.
      // 3. 'verifying' → 'cancelled' IS allowed: the on-chain poll confirmed
      //    the cancellation, so the honest pending screen must give way.
      if (TERMINAL_PHASES.has(state.phase) || state.phase === 'cancelled') return state;
      return { ...state, phase: 'cancelled', cancelReason: action.reason };
    default:
      return state;
  }
}
