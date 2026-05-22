import { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import { describe, expect, it } from 'vitest';
import {
  type Action,
  type GameState,
  gameReducer,
  INITIAL_GAME_STATE,
} from '@/ws/state/game-reducer';

// ---------------------------------------------------------------------------
// Helpers — build typed ServerMessage objects without boilerplate
// ---------------------------------------------------------------------------

function wsMsg(msg: ServerMessage): Action {
  return { type: 'WS_MESSAGE', payload: msg };
}

function queueJoined(
  opts: { gameType?: number; tier?: number; position?: number } = {},
): ServerMessage {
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

function matchPending(opts: { gameType?: number; tier?: number } = {}): ServerMessage {
  return {
    type: 'match:pending',
    payload: {
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
      tier: opts.tier ?? 1,
    },
  };
}

function matchFound(
  opts: { duelId?: string; opponent?: `0x${string}`; gameType?: number; entryAmount?: string } = {},
): ServerMessage {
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

function duelResolved(
  opts: { duelId?: string; seed?: string; winner?: `0x${string}`; gameType?: number } = {},
): ServerMessage {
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
    payload: { code } as {
      code: ServerMessage extends { type: 'error'; payload: infer P }
        ? P extends { code: infer C }
          ? C
          : never
        : never;
    },
  } as ServerMessage;
}

function forceCancelled(
  duelId = '100',
  reason: 'timeout' | 'emergency' = 'timeout',
): ServerMessage {
  return {
    type: 'duel:force_cancelled',
    payload: { duelId, reason },
  };
}

function chessGameStart(
  opts: {
    duelId?: string;
    color?: 'white' | 'black';
    opponentAddress?: `0x${string}`;
    timeMs?: number;
  } = {},
): ServerMessage {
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
        duelResult: {
          duelId: '99',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
        lastError: 'INTERNAL_ERROR',
      };
      const next = gameReducer(
        prev,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 2, position: 3 })),
      );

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
      const next = gameReducer(
        prev,
        wsMsg(matchPending({ gameType: GameType.HIGHER_LOWER, tier: 3 })),
      );

      expect(next.matchPhase).toBe('pending');
      expect(next.matchedGameType).toBe(GameType.HIGHER_LOWER);
      expect(next.matchedTierId).toBe(3);
      expect(next.queuePosition).toBeNull();
    });

    it('R.5 — match:found sets matched, activeDuelId, opponent, gameType', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(
        prev,
        wsMsg(
          matchFound({
            duelId: '42',
            opponent: '0x1111111111111111111111111111111111111111',
            gameType: GameType.DICE,
          }),
        ),
      );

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
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolving',
        activeDuelId: '42',
      };
      const next = gameReducer(
        prev,
        wsMsg(
          duelResolved({
            duelId: '42',
            seed: '987654321',
            winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            gameType: GameType.COIN_FLIP,
          }),
        ),
      );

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

    it('R.8b — duel:cancelled with no active duel (pre-match compensation) returns to searching', () => {
      // Saga compensation after a failed createDuel: it re-queues the player
      // server-side and emits duel:cancelled (duelId "0"). With activeDuelId
      // null we were never in a duel — return to 'searching' so the elapsed
      // timer resumes and the server's retry is not discarded.
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        activeDuelId: null,
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };
      const next = gameReducer(prev, wsMsg(duelCancelled('0')));

      expect(next.matchPhase).toBe('searching');
      expect(next.activeDuelId).toBeNull();
    });

    it('R.8c — after a pre-match cancel→searching, a retry match:pending is accepted', () => {
      // The whole point of R.8b: the server re-queues + reschedules the bot,
      // which emits a fresh match:pending. The phase guard accepts it only
      // from 'searching'/'offered' — proving the retry is no longer discarded.
      let s: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'pending', activeDuelId: null };
      s = gameReducer(s, wsMsg(duelCancelled('0')));
      expect(s.matchPhase).toBe('searching');
      s = gameReducer(s, wsMsg(matchPending({ tier: 1 })));
      expect(s.matchPhase).toBe('pending');
    });

    it('R.8d — duel:cancelled while idle (user cancelled, RESET_MATCH) is absorbed', () => {
      // Race: the player hits cancel during 'pending' (RESET_MATCH → idle,
      // navigating to /lobby) while the saga's createDuel was already in flight.
      // The in-flight failure emits a delayed duel:cancelled (activeDuelId still
      // null). The reducer MUST NOT resurrect the player into 'searching' — they
      // explicitly cancelled. Recovery to 'searching' applies only to pre-match
      // phases (pending/offered), never idle.
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle', activeDuelId: null };
      const next = gameReducer(prev, wsMsg(duelCancelled('0')));

      expect(next).toBe(prev); // absorbed — strict reference, no state change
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
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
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
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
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
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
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
      const afterMatch = gameReducer(
        afterJoin,
        wsMsg(
          matchFound({
            duelId: '99',
            opponent: '0x2222222222222222222222222222222222222222',
          }),
        ),
      );

      expect(afterMatch.activeDuelId).toBe('99');
      expect(afterMatch.opponent).toBe('0x2222222222222222222222222222222222222222');
    });
  });

  // -----------------------------------------------------------------------
  // Cross-game type isolation
  // -----------------------------------------------------------------------
  describe('cross-game type isolation', () => {
    it('R.16 — queue:joined for gameType=0 -> match:found with gameType=0 is correct', () => {
      let state = gameReducer(
        INITIAL_GAME_STATE,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP })),
      );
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
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: GameType.COIN_FLIP,
        },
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
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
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
    it('sets pendingGameStart from chess:game_start (matched phase + same duelId)', () => {
      // P4.4 R2 (Sonnet R2-5): chess:game_start now requires matchPhase=matched
      // AND activeDuelId === payload.duelId — anti-replay guard against stale
      // chess:game_start polluting pendingGameStart for a different duel.
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '55',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };
      const next = gameReducer(
        matched,
        wsMsg(
          chessGameStart({
            duelId: '55',
            color: 'black',
            opponentAddress: '0x3333333333333333333333333333333333333333',
            timeMs: 300000,
          }),
        ),
      );

      expect(next.pendingGameStart).toEqual({
        duelId: '55',
        color: 'black',
        opponentAddress: '0x3333333333333333333333333333333333333333',
        timeMs: 300000,
      });
    });

    it('R.43 — chess:game_start while idle: state unchanged (anti-replay)', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(chessGameStart({ duelId: '55' })));
      expect(next).toBe(INITIAL_GAME_STATE);
      expect(next.pendingGameStart).toBeNull();
    });

    it('R.44 — chess:game_start while matched with DIFFERENT duelId: state unchanged', () => {
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '200',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };
      // Stale chess:game_start for previous duel 100 — must be absorbed.
      const next = gameReducer(matched, wsMsg(chessGameStart({ duelId: '100' })));
      expect(next).toBe(matched);
      expect(next.pendingGameStart).toBeNull();
    });

    it('CLEAR_PENDING_GAME_START clears the buffer', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        pendingGameStart: {
          duelId: '55',
          color: 'white',
          opponentAddress: '0x3333333333333333333333333333333333333333',
          timeMs: 600000,
        },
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

  // -----------------------------------------------------------------------
  // S11: Stale queue:joined guard
  // -----------------------------------------------------------------------
  describe('S11: stale queue:joined guard', () => {
    it('R.35 — queue:joined while matchPhase=matched: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };
      const next = gameReducer(prev, wsMsg(queueJoined({ gameType: GameType.DICE, tier: 2 })));

      // DESIRED: stale queue:joined ignored — same reference returned
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('matched');
      expect(next.matchedGameType).toBe(GameType.COIN_FLIP);
      expect(next.matchedTierId).toBe(1);
    });

    it('R.36 — queue:joined while matchPhase=pending: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        matchedGameType: GameType.HIGHER_LOWER,
        matchedTierId: 3,
      };
      const next = gameReducer(prev, wsMsg(queueJoined({ gameType: GameType.DICE, tier: 1 })));

      // DESIRED: stale queue:joined ignored — same reference returned
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('pending');
      expect(next.matchedGameType).toBe(GameType.HIGHER_LOWER);
      expect(next.matchedTierId).toBe(3);
    });

    it('R.37 — queue:joined while matchPhase=resolving: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolving',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        matchedGameType: GameType.DICE,
        matchedTierId: 2,
      };
      const next = gameReducer(prev, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1 })));

      // DESIRED: stale queue:joined ignored — same reference returned
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('resolving');
      expect(next.matchedGameType).toBe(GameType.DICE);
      expect(next.matchedTierId).toBe(2);
    });
  });

  // -----------------------------------------------------------------------
  // P4.4: match:found stale absorption during resolving / resolved
  //
  // The bug pre-existed P4.4 and was caught by INV-MonotonicMatchPhase. These
  // example tests document the fix's intent and aid debugging — a failing R.38
  // / R.39 immediately points at the regression instead of requiring a reader
  // to chase a fast-check shrunk counter-example.
  // -----------------------------------------------------------------------
  describe('P4.4: match:found stale guards (resolving/resolved)', () => {
    it('R.38 — match:found while matchPhase=resolving: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolving',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };
      const next = gameReducer(prev, wsMsg(matchFound({ duelId: '99', gameType: GameType.DICE })));

      // DESIRED: stale match:found ignored — same reference returned, phase
      // does NOT regress from resolving (4) to matched (3).
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('resolving');
      expect(next.activeDuelId).toBe('42');
      expect(next.matchedGameType).toBe(GameType.COIN_FLIP);
    });

    it('R.39 — match:found while matchPhase=resolved: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        matchedGameType: GameType.COIN_FLIP,
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: GameType.COIN_FLIP,
        },
      };
      const next = gameReducer(prev, wsMsg(matchFound({ duelId: '99', gameType: GameType.DICE })));

      // DESIRED: stale match:found ignored — same reference returned, phase
      // does NOT regress from resolved (5) to matched (3).
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('resolved');
      expect(next.activeDuelId).toBe('42');
      expect(next.duelResult?.duelId).toBe('42');
    });
  });

  // -----------------------------------------------------------------------
  // P4.4 R1 (Sonnet-F1): duel:resolved stale absorption from pre-matched phases
  //
  // The original guard only blocked `idle`. Sonnet adversarial review caught
  // that `searching` and `pending` were silently accepting `duel:resolved`,
  // setting `duelResult` for a duel the client never tracked (fund-display
  // divergence). The fix tightens the guard to only accept from `matched`
  // or `resolving`.
  // -----------------------------------------------------------------------
  describe('P4.4 R1: duel:resolved stale guards (pre-matched phases)', () => {
    it('R.40 — duel:resolved while matchPhase=searching: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };
      const next = gameReducer(prev, wsMsg(duelResolved({ duelId: '99' })));

      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('searching');
      expect(next.duelResult).toBeNull();
    });

    it('R.41 — duel:resolved while matchPhase=pending: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        matchedGameType: GameType.HIGHER_LOWER,
        matchedTierId: 2,
      };
      const next = gameReducer(prev, wsMsg(duelResolved({ duelId: '99' })));

      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('pending');
      expect(next.duelResult).toBeNull();
    });

    // R.42 — Sonnet R2-1: phase-pass + duelId-mismatch absorption.
    // The R1 fix (Sonnet-F1) closed the phase dimension. Sonnet R2 caught the
    // duelId dimension was still open: a stale `duel:resolved` for a previous
    // duel arriving while the client is `matched` for a NEW duel would
    // overwrite `duelResult` with the previous duel's data.
    it('R.42 — duel:resolved while matched with DIFFERENT duelId: state unchanged', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '200',
        opponent: '0x1111111111111111111111111111111111111111',
        matchedGameType: GameType.COIN_FLIP,
      };
      // Stale duel:resolved for previous duel 100 — must be absorbed even
      // though phase is `matched`.
      const next = gameReducer(prev, wsMsg(duelResolved({ duelId: '100' })));

      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('matched');
      expect(next.activeDuelId).toBe('200');
      expect(next.duelResult).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // G12: Disconnect → reconnect → stale messages
  // -----------------------------------------------------------------------
  describe('disconnect and reconnect scenarios', () => {
    it('R.21 — duel:resolved after RESET (simulates reconnect) is IGNORED', () => {
      // Player was in a duel, then disconnected (RESET), then a stale
      // duel:resolved arrives from the previous session.
      const inDuel: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolving',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };

      // Simulate disconnect → reconnect via RESET
      const afterReset = gameReducer(inDuel, { type: 'RESET' });
      expect(afterReset.matchPhase).toBe('idle');

      // Stale duel:resolved arrives
      const afterStale = gameReducer(afterReset, wsMsg(duelResolved({ duelId: '42' })));

      // DESIRED: ignored — matchPhase stays idle, no duelResult set
      expect(afterStale.matchPhase).toBe('idle');
      expect(afterStale.duelResult).toBeNull();
    });

    it('R.22 — match:found after RESET is IGNORED (stale from previous session)', () => {
      const searching: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.COIN_FLIP,
      };

      // Disconnect → reconnect
      const afterReset = gameReducer(searching, { type: 'RESET' });
      expect(afterReset.matchPhase).toBe('idle');

      // Stale match:found from previous session
      const afterStale = gameReducer(afterReset, wsMsg(matchFound({ duelId: '50' })));

      // DESIRED: ignored — same reference returned
      expect(afterStale).toBe(afterReset);
      expect(afterStale.matchPhase).toBe('idle');
      expect(afterStale.activeDuelId).toBeNull();
    });

    it('R.23 — duel:resolving when matchPhase=idle is handled gracefully', () => {
      // A stale duel:resolving arrives when the player is idle
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle' };
      const next = gameReducer(prev, wsMsg(duelResolving('99')));

      // DESIRED: ignored — must not transition to resolving from idle
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('idle');
    });

    it('R.24 — duel:resolving when matchPhase=searching is handled gracefully', () => {
      // A stale duel:resolving from a previous duel arrives while player is searching
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.DICE,
        matchedTierId: 1,
      };
      const next = gameReducer(prev, wsMsg(duelResolving('old-duel')));

      // DESIRED: ignored — must not transition to resolving from searching
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('searching');
    });
  });

  // -----------------------------------------------------------------------
  // G13: Rapid play-again race conditions
  // -----------------------------------------------------------------------
  describe('rapid play-again sequences', () => {
    it('R.25 — RESET_MATCH → queue:joined → immediate queue:left → queue:joined works', () => {
      // Player finishes a duel, hits play again, cancels instantly, then joins again
      let state: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
      };

      // Step 1: RESET_MATCH (play again)
      state = gameReducer(state, { type: 'RESET_MATCH' });
      expect(state.matchPhase).toBe('idle');

      // Step 2: queue:joined
      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1 })));
      expect(state.matchPhase).toBe('searching');

      // Step 3: Cancel — RESET_MATCH sets idle, then queue:left arrives
      state = gameReducer(state, { type: 'RESET_MATCH' });
      expect(state.matchPhase).toBe('idle');
      state = gameReducer(state, wsMsg(queueLeft()));
      expect(state.matchPhase).toBe('idle');

      // Step 4: Join again
      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 2 })));
      expect(state.matchPhase).toBe('searching');
      expect(state.matchedTierId).toBe(2);
      expect(state.duelResult).toBeNull();
    });

    it('R.26 — resolved → RESET_MATCH → queue:joined → match:found — full cycle no bleed', () => {
      // Complete cycle: old duel resolved, play again, new duel starts
      let state: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
        duelResult: {
          duelId: '42',
          seed: '999',
          winner: '0x1111111111111111111111111111111111111111',
          gameType: GameType.COIN_FLIP,
        },
      };

      state = gameReducer(state, { type: 'RESET_MATCH' });
      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.DICE, tier: 3 })));
      state = gameReducer(
        state,
        wsMsg(
          matchFound({
            duelId: '43',
            opponent: '0x2222222222222222222222222222222222222222',
            gameType: GameType.DICE,
          }),
        ),
      );

      // No bleed from previous duel
      expect(state.matchPhase).toBe('matched');
      expect(state.activeDuelId).toBe('43');
      expect(state.opponent).toBe('0x2222222222222222222222222222222222222222');
      expect(state.matchedGameType).toBe(GameType.DICE);
      expect(state.duelResult).toBeNull(); // cleared by queue:joined
    });

    it('R.27 — 3 consecutive RESET_MATCH → queue:joined cycles — no state accumulation', () => {
      let state: GameState = INITIAL_GAME_STATE;

      for (let i = 0; i < 3; i++) {
        // Simulate a full duel cycle each time
        state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1 })));
        state = gameReducer(state, wsMsg(matchFound({ duelId: `${100 + i}` })));
        state = gameReducer(state, wsMsg(duelResolving(`${100 + i}`)));
        state = gameReducer(
          state,
          wsMsg(
            duelResolved({
              duelId: `${100 + i}`,
              winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            }),
          ),
        );
        state = gameReducer(state, { type: 'RESET_MATCH' });
      }

      // After 3 cycles + final RESET_MATCH, should be clean idle
      expect(state.matchPhase).toBe('idle');
      expect(state.activeDuelId).toBeNull();
      expect(state.opponent).toBeNull();
      expect(state.isOpponentBot).toBe(false);
      expect(state.queuePosition).toBeNull();
      expect(state.matchedGameType).toBeNull();
      expect(state.matchedTierId).toBeNull();
      expect(state.pendingGameStart).toBeNull();
      expect(state.forceCancelledDuel).toBeNull();
    });

    it('R.28 — RESET_MATCH during pending → idle, then queue:joined works', () => {
      const pending: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        matchedGameType: GameType.HIGHER_LOWER,
        matchedTierId: 2,
      };

      let state = gameReducer(pending, { type: 'RESET_MATCH' });
      expect(state.matchPhase).toBe('idle');
      expect(state.matchedGameType).toBeNull();

      state = gameReducer(state, wsMsg(queueJoined({ gameType: GameType.DICE, tier: 1 })));
      expect(state.matchPhase).toBe('searching');
      expect(state.matchedGameType).toBe(GameType.DICE);
    });
  });

  // -----------------------------------------------------------------------
  // G14: match:pending guards
  // -----------------------------------------------------------------------
  describe('match:pending guards', () => {
    it('R.29 — match:pending when matchPhase=idle is IGNORED (stale)', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle' };
      const next = gameReducer(
        prev,
        wsMsg(matchPending({ gameType: GameType.COIN_FLIP, tier: 1 })),
      );

      // DESIRED: stale match:pending ignored — same reference returned
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('idle');
    });

    it('R.30 — match:pending when matchPhase=matched is IGNORED', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        matchedGameType: GameType.DICE,
        matchedTierId: 2,
      };
      const next = gameReducer(
        prev,
        wsMsg(matchPending({ gameType: GameType.COIN_FLIP, tier: 1 })),
      );

      // DESIRED: already matched, stale pending ignored — same reference
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('matched');
      expect(next.activeDuelId).toBe('42');
    });

    it('R.31 — match:pending when matchPhase=resolved is IGNORED', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
        },
      };
      const next = gameReducer(
        prev,
        wsMsg(matchPending({ gameType: GameType.COIN_FLIP, tier: 1 })),
      );

      // DESIRED: resolved state, stale pending ignored — same reference
      expect(next).toBe(prev);
      expect(next.matchPhase).toBe('resolved');
    });
  });

  // -----------------------------------------------------------------------
  // G15: Idempotency — duplicate messages
  // -----------------------------------------------------------------------
  describe('idempotency — duplicate messages', () => {
    it('R.32 — duplicate duel:resolved with same duelId — state unchanged on 2nd', () => {
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };

      // First duel:resolved — transitions to resolved
      const resolvedPayload = duelResolved({
        duelId: '42',
        seed: '123',
        winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        gameType: GameType.COIN_FLIP,
      });
      const first = gameReducer(matched, wsMsg(resolvedPayload));
      expect(first.matchPhase).toBe('resolved');

      // Second identical duel:resolved — should return same reference (no mutation)
      const second = gameReducer(first, wsMsg(resolvedPayload));
      expect(second).toBe(first); // exact same reference — idempotent
    });

    it('R.33 — duplicate match:found with same duelId — state unchanged on 2nd', () => {
      const searching: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const mf = matchFound({
        duelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        gameType: GameType.COIN_FLIP,
      });

      // First match:found — transitions to matched
      const first = gameReducer(searching, wsMsg(mf));
      expect(first.matchPhase).toBe('matched');

      // Second identical match:found — should return same reference (no mutation)
      const second = gameReducer(first, wsMsg(mf));
      expect(second).toBe(first); // exact same reference — idempotent
    });

    it('R.34 — duplicate queue:joined — stays in searching, no side effects', () => {
      const first = gameReducer(
        INITIAL_GAME_STATE,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1, position: 3 })),
      );
      expect(first.matchPhase).toBe('searching');

      // Second identical queue:joined
      const second = gameReducer(
        first,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1, position: 3 })),
      );

      // Phase stays searching, values unchanged
      expect(second.matchPhase).toBe('searching');
      expect(second.matchedGameType).toBe(GameType.COIN_FLIP);
      expect(second.matchedTierId).toBe(1);
      expect(second.queuePosition).toBe(3);
      expect(second.duelResult).toBeNull();
      expect(second.lastError).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // R.CON — queue:bot_offered (Property #8 — MATCHMAKING-CONSTITUTION)
  // -----------------------------------------------------------------------
  describe('queue:bot_offered transitions', () => {
    function botOffered(
      opts: { tier?: number; gameType?: number; timeoutMs?: number } = {},
    ): ServerMessage {
      return {
        type: 'queue:bot_offered',
        payload: {
          tier: opts.tier ?? 1,
          gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
          timeoutMs: opts.timeoutMs ?? 10_000,
        },
      };
    }

    it('R.CON.1 — queue:bot_offered from searching transitions to offered + stores expiresInMs', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(prev, wsMsg(botOffered({ timeoutMs: 10_000 })));

      expect(next.matchPhase).toBe('offered');
      expect(next.botOfferExpiresInMs).toBe(10_000);
      // Bucket info is preserved so the UI keeps showing the right tier/game.
      expect(next.matchedGameType).toBe(GameType.COIN_FLIP);
      expect(next.matchedTierId).toBe(1);
    });

    it('R.CON.2 — queue:bot_offered ignored when matchPhase is idle (stale)', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(botOffered()));

      expect(next).toBe(INITIAL_GAME_STATE);
    });

    it('R.CON.3 — queue:bot_offered ignored when matchPhase is pending (stale)', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(prev, wsMsg(botOffered()));

      expect(next).toBe(prev);
    });

    it('R.CON.4 — queue:left from offered transitions to idle and clears botOfferExpiresInMs', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'offered',
        botOfferExpiresInMs: 10_000,
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(prev, wsMsg(queueLeft()));

      expect(next.matchPhase).toBe('idle');
      expect(next.botOfferExpiresInMs).toBeNull();
      expect(next.matchedGameType).toBeNull();
      expect(next.matchedTierId).toBeNull();
    });

    it('R.CON.5 — match:pending from offered (accept path) transitions to pending', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'offered',
        botOfferExpiresInMs: 10_000,
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(prev, wsMsg(matchPending({ tier: 1, gameType: GameType.COIN_FLIP })));

      expect(next.matchPhase).toBe('pending');
      expect(next.botOfferExpiresInMs).toBeNull();
    });

    it('R.CON.6 — RESET_MATCH from offered clears botOfferExpiresInMs', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'offered',
        botOfferExpiresInMs: 10_000,
      };

      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      expect(next.botOfferExpiresInMs).toBeNull();
    });
  });
});
