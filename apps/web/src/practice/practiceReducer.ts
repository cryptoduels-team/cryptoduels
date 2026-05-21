/**
 * practiceReducer.ts — pure state machine for a practice session.
 *
 * Design invariants:
 *  - Pure function: no side effects, no I/O, no React.
 *  - ZERO imports from wallet/, worker/, contracts/, wagmi, viem, WebSocket.
 *  - No USDC/txHash/money fields of any kind.
 *  - Instant game resolution uses cryptoRandomByte (4 calls → 32-bit bigint seed).
 *  - Interactive games (chess, pong) resolve via the gameOver() action dispatched
 *    by the UI component — the reducer does NOT import ChessBot/PongBot.
 */

import { cryptoRandomByte } from '@/shared/lib/random';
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
  | { type: 'RESOLVE_INSTANT' }
  | { type: 'GAME_OVER'; result: PracticeResult }
  | { type: 'RESTART' };

export function selectGame(gameId: PracticeGameId): PracticeAction {
  return { type: 'SELECT_GAME', gameId };
}

export function resolveInstantGame(): PracticeAction {
  return { type: 'RESOLVE_INSTANT' };
}

export function gameOver(result: PracticeResult): PracticeAction {
  return { type: 'GAME_OVER', result };
}

export function restart(): PracticeAction {
  return { type: 'RESTART' };
}

// ── Seed ───────────────────────────────────────────────────────────────────

/**
 * Build a 32-bit bigint seed from 4 crypto-random bytes.
 * Bit layout mirrors the resolver contracts: byte0 = bits 0-7, etc.
 */
function buildSeed(): bigint {
  const b0 = BigInt(cryptoRandomByte());
  const b1 = BigInt(cryptoRandomByte());
  const b2 = BigInt(cryptoRandomByte());
  const b3 = BigInt(cryptoRandomByte());
  return b0 | (b1 << 8n) | (b2 << 16n) | (b3 << 24n);
}

// ── Instant resolution ─────────────────────────────────────────────────────

function resolveInstant(gameId: PracticeGameId): PracticeResult {
  const seed = buildSeed();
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

      const result = resolveInstant(state.gameId);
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
