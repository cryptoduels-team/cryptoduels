/**
 * practiceReducer.ts — pure state machine for a practice session.
 *
 * Design invariants:
 *  - Pure function: no side effects, no I/O, no React.
 *  - ZERO imports from wallet/, worker/, contracts/, wagmi, viem, WebSocket.
 *  - No USDC/txHash/money fields of any kind.
 *  - Instant game resolution is deterministic given a seed: callers (hooks)
 *    generate the seed outside the reducer and pass it via the action payload.
 *    This keeps the reducer 100% pure — React Strict Mode can invoke it twice
 *    with the same inputs and always get the same output.
 *  - Interactive games (chess, pong) resolve via the gameOver() action dispatched
 *    by the UI component — the reducer does NOT import ChessBot/PongBot.
 */

import { interpretResult as coinFlipResolver } from '@/games/coin-flip/resolver';
import { interpretResult as diceResolver } from '@/games/dice/resolver';
import { interpretResult as higherLowerResolver } from '@/games/higher-lower/resolver';

import type { PracticeGameId, PracticeResult, PracticeState } from './types';

// ── Constants ──────────────────────────────────────────────────────────────

/** Synthetic player identifiers — no wallet address required. */
const PLAYER_ID = 'tú';
const MACHINE_ID = 'máquina';

/** Instant games resolve locally; interactive games wait for gameOver(). */
const INSTANT_GAMES: ReadonlySet<PracticeGameId> = new Set([
  'coin-flip',
  'dice',
  'higher-lower',
]);

// ── Actions ────────────────────────────────────────────────────────────────

export type PracticeAction =
  | { type: 'SELECT_GAME'; gameId: PracticeGameId }
  /**
   * Resolve an instant game. The caller (hook/action creator) MUST generate
   * the seed before dispatching so the reducer stays pure and deterministic.
   */
  | { type: 'RESOLVE_INSTANT'; seed: bigint }
  | { type: 'GAME_OVER'; result: PracticeResult }
  | { type: 'RESTART' };

export function selectGame(gameId: PracticeGameId): PracticeAction {
  return { type: 'SELECT_GAME', gameId };
}

/**
 * Create a RESOLVE_INSTANT action with an explicit pre-generated seed.
 * The seed must be produced by the caller (e.g. usePracticeMachine hook)
 * so that entropy generation stays outside the pure reducer.
 */
export function resolveInstantGame(seed: bigint): PracticeAction {
  return { type: 'RESOLVE_INSTANT', seed };
}

export function gameOver(result: PracticeResult): PracticeAction {
  return { type: 'GAME_OVER', result };
}

export function restart(): PracticeAction {
  return { type: 'RESTART' };
}

// ── Instant resolution ─────────────────────────────────────────────────────

/**
 * Resolve an instant game deterministically given a pre-generated seed.
 * Pure function — no I/O, no side effects.
 */
function resolveInstant(gameId: PracticeGameId, seed: bigint): PracticeResult {
  const players: [string, string] = [PLAYER_ID, MACHINE_ID];

  let gameResult: ReturnType<typeof coinFlipResolver>;

  if (gameId === 'coin-flip') {
    gameResult = coinFlipResolver(seed, players);
  } else if (gameId === 'dice') {
    gameResult = diceResolver(seed, players);
  } else {
    // higher-lower
    gameResult = higherLowerResolver(seed, players);
  }

  const playerWon = gameResult.winnerId === PLAYER_ID;

  if (gameResult.isTie) {
    return {
      outcome: 'draw',
      playerResult: gameResult.winnerDisplay,
      opponentResult: gameResult.loserDisplay,
    };
  }

  return {
    outcome: playerWon ? 'win' : 'loss',
    playerResult: playerWon ? gameResult.winnerDisplay : gameResult.loserDisplay,
    opponentResult: playerWon ? gameResult.loserDisplay : gameResult.winnerDisplay,
  };
}

// ── Initial state ──────────────────────────────────────────────────────────

const INITIAL_STATE: PracticeState = { phase: 'choosing' };

// ── Reducer ────────────────────────────────────────────────────────────────

export function practiceReducer(
  state: PracticeState = INITIAL_STATE,
  action: PracticeAction,
): PracticeState {
  switch (action.type) {
    case 'SELECT_GAME': {
      // Spec: result phase exits only via restart(). SELECT_GAME from result is a no-op.
      if (state.phase === 'result') return state;
      // From choosing → playing; from playing (same game) → no-op
      if (state.phase === 'choosing') {
        return { phase: 'playing', gameId: action.gameId };
      }
      if (state.phase === 'playing' && state.gameId === action.gameId) {
        return state;
      }
      // Selecting a different game from playing restarts selection
      return { phase: 'playing', gameId: action.gameId };
    }

    case 'RESOLVE_INSTANT': {
      // Only valid from playing phase with an instant game
      if (state.phase !== 'playing') return state;
      if (!INSTANT_GAMES.has(state.gameId)) return state;

      const result = resolveInstant(state.gameId, action.seed);
      return { phase: 'result', gameId: state.gameId, result };
    }

    case 'GAME_OVER': {
      // Only valid from playing phase (interactive games dispatch this)
      if (state.phase !== 'playing') return state;
      return { phase: 'result', gameId: state.gameId, result: action.result };
    }

    case 'RESTART': {
      if (state.phase !== 'result') return state;
      return INITIAL_STATE;
    }

    default:
      return state;
  }
}
