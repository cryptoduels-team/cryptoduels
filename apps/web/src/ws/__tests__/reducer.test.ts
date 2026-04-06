import { describe, it, expect } from 'vitest';
import {
  gameReducer,
  INITIAL_GAME_STATE,
  type Action,
  type GameState,
} from '@/ws/WebSocketProvider';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import { GameType } from '@cryptoduels/shared/src/types/duel';

// ---------------------------------------------------------------------------
// Helpers — build typed ServerMessage objects without boilerplate
// ---------------------------------------------------------------------------

function wsMsg(msg: ServerMessage): Action {
  return { type: 'WS_MESSAGE', payload: msg };
}

function queueJoined(opts: {
  gameType?: number;
  tier?: number;
  position?: number;
} = {}): ServerMessage {
  return {
    type: 'queue:joined',
    correlationId: 'cid-qj',
    payload: {
      gameType: opts.gameType as GameType | undefined,
      tier: opts.tier ?? 1,
      position: opts.position ?? 1,
    },
  };
}

function queueLeft(): ServerMessage {
  return { type: 'queue:left' };
}

function matchPending(opts: {
  gameType?: number;
  tier?: number;
} = {}): ServerMessage {
  return {
    type: 'match:pending',
    payload: {
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
      tier: opts.tier ?? 1,
    },
  };
}

function matchFound(opts: {
  duelId?: string;
  opponent?: `0x${string}`;
  gameType?: number;
  entryAmount?: string;
} = {}): ServerMessage {
  return {
    type: 'match:found',
    correlationId: 'cid-mf',
    payload: {
      duelId: opts.duelId ?? '100',
      opponent: opts.opponent ?? '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
      entryAmount: opts.entryAmount ?? '5000000',
    },
  };
}

function duelResolving(duelId = '100'): ServerMessage {
  return {
    type: 'duel:resolving',
    payload: { duelId },
  };
}

function duelResolved(opts: {
  duelId?: string;
  seed?: string;
  winner?: `0x${string}`;
  gameType?: number;
} = {}): ServerMessage {
  return {
    type: 'duel:resolved',
    correlationId: 'cid-dr',
    payload: {
      duelId: opts.duelId ?? '100',
      seed: opts.seed ?? '123456789',
      winner: opts.winner ?? '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
    },
  };
}

function duelCancelled(duelId = '100'): ServerMessage {
  return {
    type: 'duel:cancelled',
    correlationId: 'cid-dc',
    payload: { duelId, reason: 'opponent_left' },
  };
}

function errorMsg(code: string): ServerMessage {
  return {
    type: 'error',
    payload: { code } as { code: ServerMessage extends { type: 'error'; payload: infer P } ? P extends { code: infer C } ? C : never : never },
  } as ServerMessage;
}

function forceCancelled(duelId = '100', reason: 'timeout' | 'emergency' = 'timeout'): ServerMessage {
  return {
    type: 'duel:force_cancelled',
    payload: { duelId, reason },
  };
}

function chessGameStart(opts: {
  duelId?: string;
  color?: 'white' | 'black';
  opponentAddress?: `0x${string}`;
  timeMs?: number;
} = {}): ServerMessage {
  return {
    type: 'chess:game_start',
    correlationId: 'cid-cgs',
    payload: {
      duelId: opts.duelId ?? '100',
      color: opts.color ?? 'white',
      opponentAddress: opts.opponentAddress ?? '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      timeMs: opts.timeMs ?? 600000,
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WS Game Reducer', () => {
  // -----------------------------------------------------------------------
  // R.1 — Initial state
  // -----------------------------------------------------------------------
  describe('initial state', () => {
    it('R.1 — matchPhase is idle, activeDuelId and opponent are null', () => {
      expect(INITIAL_GAME_STATE.matchPhase).toBe('idle');
      expect(INITIAL_GAME_STATE.activeDuelId).toBeNull();
      expect(INITIAL_GAME_STATE.opponent).toBeNull();
      expect(INITIAL_GAME_STATE.isOpponentBot).toBe(false);
      expect(INITIAL_GAME_STATE.matchedGameType).toBeNull();
      expect(INITIAL_GAME_STATE.matchedTierId).toBeNull();
      expect(INITIAL_GAME_STATE.duelResult).toBeNull();
      expect(INITIAL_GAME_STATE.lastError).toBeNull();
      expect(INITIAL_GAME_STATE.pendingGameStart).toBeNull();
      expect(INITIAL_GAME_STATE.forceCancelledDuel).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // State machine transitions
  // -----------------------------------------------------------------------
  describe('state machine transitions', () => {
    it('R.2 — queue:joined sets searching, clears duelResult and lastError', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        duelResult: { duelId: '99', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: 0 },
        lastError: 'INTERNAL_ERROR',
      };
      const next = gameReducer(prev, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 2, position: 3 })));

      expect(next.matchPhase).toBe('searching');
      expect(next.duelResult).toBeNull();
      expect(next.lastError).toBeNull();
      expect(next.queuePosition).toBe(3);
      expect(next.matchedGameType).toBe(GameType.COIN_FLIP);
      expect(next.matchedTierId).toBe(2);
    });

    it('R.3 — queue:left after RESET_MATCH clears all match state', () => {
      // In the real cancel flow, RESET_MATCH runs first (sets idle),
      // then queue:left arrives from the server. queue:left only processes
      // when matchPhase is 'idle' to prevent stale queue:left from stomping.
      const afterSearch: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        queuePosition: 2,
        matchedGameType: GameType.DICE,
        matchedTierId: 1,
      };
      // Step 1: RESET_MATCH (dispatched by handleCancel before queue:leave)
      const afterReset = gameReducer(afterSearch, { type: 'RESET_MATCH' });
      expect(afterReset.matchPhase).toBe('idle');

      // Step 2: queue:left arrives from server
      const next = gameReducer(afterReset, wsMsg(queueLeft()));
      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
      expect(next.isOpponentBot).toBe(false);
      expect(next.queuePosition).toBeNull();
      expect(next.matchedGameType).toBeNull();
      expect(next.matchedTierId).toBeNull();
    });

    it('R.4 — match:pending sets pending phase', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(prev, wsMsg(matchPending({ gameType: GameType.HIGHER_LOWER, tier: 3 })));

      expect(next.matchPhase).toBe('pending');
      expect(next.matchedGameType).toBe(GameType.HIGHER_LOWER);
      expect(next.matchedTierId).toBe(3);
      expect(next.queuePosition).toBeNull();
    });

    it('R.5 — match:found sets matched, activeDuelId, opponent, gameType', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(prev, wsMsg(matchFound({
        duelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        gameType: GameType.DICE,
      })));

      expect(next.matchPhase).toBe('matched');
      expect(next.activeDuelId).toBe('42');
      expect(next.opponent).toBe('0x1111111111111111111111111111111111111111');
      expect(next.matchedGameType).toBe(GameType.DICE);
      expect(next.queuePosition).toBeNull();
    });

    it('R.6 — duel:resolving sets resolving phase', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '42' };
      const next = gameReducer(prev, wsMsg(duelResolving('42')));

      expect(next.matchPhase).toBe('resolving');
    });

    it('R.7 — duel:resolved sets resolved phase and duelResult', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'resolving', activeDuelId: '42' };
      const next = gameReducer(prev, wsMsg(duelResolved({
        duelId: '42',
        seed: '987654321',
        winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        gameType: GameType.COIN_FLIP,
      })));

      expect(next.matchPhase).toBe('resolved');
      expect(next.duelResult).toEqual({
        duelId: '42',
        seed: '987654321',
        winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        gameType: GameType.COIN_FLIP,
      });
    });

    it('R.8 — duel:cancelled resets to idle and clears match state', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        isOpponentBot: false,
      };
      const next = gameReducer(prev, wsMsg(duelCancelled('42')));

      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
      expect(next.duelResult).toBeNull();
      expect(next.pendingGameStart).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // RESET_MATCH action
  // -----------------------------------------------------------------------
  describe('RESET_MATCH action', () => {
    it('R.9 — resets matchPhase to idle, clears activeDuelId and opponent', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        isOpponentBot: true,
        queuePosition: 5,
        matchedGameType: GameType.DICE,
        matchedTierId: 2,
      };
      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
      expect(next.isOpponentBot).toBe(false);
      expect(next.queuePosition).toBeNull();
      expect(next.matchedGameType).toBeNull();
      expect(next.matchedTierId).toBeNull();
    });

    it('R.10 — RESET_MATCH does NOT clear duelResult (design choice)', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        duelResult: { duelId: '42', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: 0 },
      };
      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      // duelResult is intentionally preserved — allows result screen to read it after reset
      expect(next.duelResult).toEqual(prev.duelResult);
    });

    it('R.11 — RESET_MATCH after resolved goes back to idle', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        duelResult: { duelId: '42', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: 0 },
      };
      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Guards — stale message protection
  // -----------------------------------------------------------------------
  describe('stale message guards', () => {
    it('R.12 — match:found when matchPhase=idle is IGNORED', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle' };
      const next = gameReducer(prev, wsMsg(matchFound()));

      expect(next).toBe(prev); // exact same reference — no state change
      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
    });

    it('R.13 — duel:resolved when matchPhase=idle is IGNORED (stale message guard)', () => {
      // A stale duel:resolved arriving when the player is idle (not in a duel)
      // must be discarded. Otherwise it puts the UI into "resolved" with no active duel.
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle' };
      const next = gameReducer(prev, wsMsg(duelResolved()));

      // DESIRED: stale message ignored, state unchanged
      expect(next.matchPhase).toBe('idle');
      expect(next.duelResult).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Play-again flow
  // -----------------------------------------------------------------------
  describe('play-again flow', () => {
    it('R.14 — RESET_MATCH -> queue:joined -> match:found -> full cycle works', () => {
      // Start from a resolved state
      let state: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        duelResult: { duelId: '42', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: 0 },
      };

      // Step 1: RESET_MATCH
      state = gameReducer(state, { type: 'RESET_MATCH' });
      expect(state.matchPhase).toBe('idle');
      expect(state.activeDuelId).toBeNull();

      // Step 2: queue:joined
      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.DICE, tier: 1 })));
      expect(state.matchPhase).toBe('searching');
      expect(state.duelResult).toBeNull(); // cleared by queue:joined
      expect(state.matchedGameType).toBe(GameType.DICE);

      // Step 3: match:found
      state = gameReducer(state, wsMsg(matchFound({ duelId: '43', gameType: GameType.DICE })));
      expect(state.matchPhase).toBe('matched');
      expect(state.activeDuelId).toBe('43');
    });

    it('R.15 — RESET_MATCH clears opponent and activeDuelId so new match:found can set them', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
      };

      const afterReset = gameReducer(prev, { type: 'RESET_MATCH' });
      expect(afterReset.activeDuelId).toBeNull();
      expect(afterReset.opponent).toBeNull();

      // Now a new search cycle
      const afterJoin = gameReducer(afterReset, wsMsg(queueJoined()));
      const afterMatch = gameReducer(afterJoin, wsMsg(matchFound({
        duelId: '99',
        opponent: '0x2222222222222222222222222222222222222222',
      })));

      expect(afterMatch.activeDuelId).toBe('99');
      expect(afterMatch.opponent).toBe('0x2222222222222222222222222222222222222222');
    });
  });

  // -----------------------------------------------------------------------
  // Cross-game type isolation
  // -----------------------------------------------------------------------
  describe('cross-game type isolation', () => {
    it('R.16 — queue:joined for gameType=0 -> match:found with gameType=0 is correct', () => {
      let state = gameReducer(INITIAL_GAME_STATE, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP })));
      expect(state.matchedGameType).toBe(GameType.COIN_FLIP);

      state = gameReducer(state, wsMsg(matchFound({ gameType: GameType.COIN_FLIP })));
      expect(state.matchedGameType).toBe(GameType.COIN_FLIP);
    });

    it('R.17 — RESET_MATCH -> queue:joined for gameType=3 -> no bleed from previous game', () => {
      // Previous game was COIN_FLIP resolved
      let state: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        matchedGameType: GameType.COIN_FLIP,
        duelResult: { duelId: '42', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: GameType.COIN_FLIP },
      };

      // Reset and start a chess game
      state = gameReducer(state, { type: 'RESET_MATCH' });
      expect(state.matchedGameType).toBeNull(); // cleared by RESET_MATCH

      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.CHESS })));
      expect(state.matchedGameType).toBe(GameType.CHESS);

      state = gameReducer(state, wsMsg(matchFound({ gameType: GameType.CHESS })));
      expect(state.matchedGameType).toBe(GameType.CHESS);
      // duelResult from previous game was cleared by queue:joined
      expect(state.duelResult).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Error states
  // -----------------------------------------------------------------------
  describe('error states', () => {
    it('R.18 — error message sets lastError', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(errorMsg('QUEUE_FULL')));
      expect(next.lastError).toBe('QUEUE_FULL');
    });

    it('R.18b — error during searching resets matchPhase to idle', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(prev, wsMsg(errorMsg('INSUFFICIENT_BALANCE')));

      expect(next.matchPhase).toBe('idle');
      expect(next.lastError).toBe('INSUFFICIENT_BALANCE');
    });

    it('R.18c — error during matched does NOT reset matchPhase', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched' };
      const next = gameReducer(prev, wsMsg(errorMsg('INTERNAL_ERROR')));

      expect(next.matchPhase).toBe('matched');
      expect(next.lastError).toBe('INTERNAL_ERROR');
    });

    it('R.19 — queue:joined after error clears lastError', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, lastError: 'QUEUE_FULL' };
      const next = gameReducer(prev, wsMsg(queueJoined()));

      expect(next.lastError).toBeNull();
      expect(next.matchPhase).toBe('searching');
    });
  });

  // -----------------------------------------------------------------------
  // Race condition: late queue:left
  // -----------------------------------------------------------------------
  describe('race conditions', () => {
    it('R.20 — late queue:left does NOT stomp active search state', () => {
      // User starts searching
      let state = gameReducer(INITIAL_GAME_STATE, wsMsg(queueJoined({ tier: 1 })));
      expect(state.matchPhase).toBe('searching');

      // Late queue:left from PREVIOUS leave arrives after the new join.
      // DESIRED: the reducer ignores queue:left when matchPhase is 'searching'
      // or later, because the player is actively in a new queue.
      state = gameReducer(state, wsMsg(queueLeft()));

      // State should NOT be reset — player is still searching
      expect(state.matchPhase).toBe('searching');
    });
  });

  // -----------------------------------------------------------------------
  // RESET action (full reset)
  // -----------------------------------------------------------------------
  describe('RESET action', () => {
    it('RESET returns exact initial state', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        duelResult: { duelId: '42', seed: '1', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', gameType: 0 },
        lastError: 'INTERNAL_ERROR',
      };
      const next = gameReducer(prev, { type: 'RESET' });
      expect(next).toEqual(INITIAL_GAME_STATE);
    });
  });

  // -----------------------------------------------------------------------
  // duel:force_cancelled
  // -----------------------------------------------------------------------
  describe('duel:force_cancelled', () => {
    it('resets to idle and sets forceCancelledDuel', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolving',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
      };
      const next = gameReducer(prev, wsMsg(forceCancelled('42', 'timeout')));

      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
      expect(next.forceCancelledDuel).toEqual({ duelId: '42', reason: 'timeout' });
    });

    it('CLEAR_FORCE_CANCELLED clears the banner', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        forceCancelledDuel: { duelId: '42', reason: 'timeout' },
      };
      const next = gameReducer(prev, { type: 'CLEAR_FORCE_CANCELLED' });
      expect(next.forceCancelledDuel).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // chess:game_start buffering
  // -----------------------------------------------------------------------
  describe('chess:game_start buffering', () => {
    it('sets pendingGameStart from chess:game_start', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(chessGameStart({
        duelId: '55',
        color: 'black',
        opponentAddress: '0x3333333333333333333333333333333333333333',
        timeMs: 300000,
      })));

      expect(next.pendingGameStart).toEqual({
        duelId: '55',
        color: 'black',
        opponentAddress: '0x3333333333333333333333333333333333333333',
        timeMs: 300000,
      });
    });

    it('CLEAR_PENDING_GAME_START clears the buffer', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        pendingGameStart: { duelId: '55', color: 'white', opponentAddress: '0x3333333333333333333333333333333333333333', timeMs: 600000 },
      };
      const next = gameReducer(prev, { type: 'CLEAR_PENDING_GAME_START' });
      expect(next.pendingGameStart).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // Unknown action / unhandled message types
  // -----------------------------------------------------------------------
  describe('passthrough', () => {
    it('unhandled message types return same state', () => {
      const msg: ServerMessage = { type: 'pong' };
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(msg));
      expect(next).toBe(INITIAL_GAME_STATE);
    });

    it('matchmaking:stats does not mutate state', () => {
      const msg: ServerMessage = {
        type: 'matchmaking:stats',
        payload: { totalWaiting: 5, totalInDuel: 3, online: 10 },
      };
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(msg));
      expect(next).toBe(INITIAL_GAME_STATE);
    });
  });
});
