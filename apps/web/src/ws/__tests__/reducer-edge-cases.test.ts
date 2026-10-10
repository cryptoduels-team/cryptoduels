/**
 * WS Game Reducer — edge cases (synchronous transitions).
 *
 * Includes: cross-game type isolation, error states, race conditions,
 * force-cancelled duels.
 *
 * Split from the original 1331 LoC reducer.test.ts (PR-B2). Event-streaming
 * concerns (buffering, idempotency, bot offers) live in reducer-event-streaming.test.ts.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { describe, expect, it } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type Action, type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

// ---------------------------------------------------------------------------
// Helpers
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

function matchFound(
  opts: { duelId?: string; opponent?: `0x${string}`; gameType?: number } = {},
): ServerMessage {
  return {
    type: 'match:found',
    correlationId: 'cid-mf',
    payload: {
      duelId: opts.duelId ?? '100',
      opponent: opts.opponent ?? '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
      entryAmount: '5000000',
    },
  };
}

function errorMsg(code: string): ServerMessage {
  return { type: 'error', payload: { code } } as unknown as ServerMessage;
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WS Game Reducer — edge cases (sync transitions)', () => {
  describe('cross-game type isolation', () => {
    it('R.16 -- queue:joined for gameType=0 -> match:found with gameType=0 is correct', () => {
      let state = gameReducer(
        INITIAL_GAME_STATE,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP })),
      );
      expect(state.matchedGameType).toBe(GameType.COIN_FLIP);

      state = gameReducer(state, wsMsg(matchFound({ gameType: GameType.COIN_FLIP })));
      expect(state.matchedGameType).toBe(GameType.COIN_FLIP);
    });

    it('R.17 -- RESET_MATCH -> queue:joined for gameType=3 -> no bleed from previous game', () => {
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
          resolutionSource: 'vrf',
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

  describe('error states', () => {
    it('R.18 -- error message sets lastError', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(errorMsg('QUEUE_FULL')));
      expect(next.lastError).toBe('QUEUE_FULL');
    });

    it('R.18b -- error during searching resets matchPhase to idle', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(prev, wsMsg(errorMsg('INSUFFICIENT_BALANCE')));

      expect(next.matchPhase).toBe('idle');
      expect(next.lastError).toBe('INSUFFICIENT_BALANCE');
    });

    it('R.18c -- error during matched does NOT reset matchPhase', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched' };
      const next = gameReducer(prev, wsMsg(errorMsg('INTERNAL_ERROR')));

      expect(next.matchPhase).toBe('matched');
      expect(next.lastError).toBe('INTERNAL_ERROR');
    });

    it('R.19 -- queue:joined after error clears lastError', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, lastError: WsErrorCode.RATE_LIMITED };
      const next = gameReducer(prev, wsMsg(queueJoined()));

      expect(next.lastError).toBeNull();
      expect(next.matchPhase).toBe('searching');
    });
  });

  describe('race conditions', () => {
    it('R.20 -- late queue:left does NOT stomp active search state', () => {
      // User starts searching
      let state = gameReducer(INITIAL_GAME_STATE, wsMsg(queueJoined({ tier: 1 })));
      expect(state.matchPhase).toBe('searching');

      // Late queue:left from PREVIOUS leave arrives after the new join.
      // DESIRED: the reducer ignores queue:left when matchPhase is 'searching'
      // or later, because the player is actively in a new queue.
      state = gameReducer(state, wsMsg(queueLeft()));

      // State should NOT be reset -- player is still searching
      expect(state.matchPhase).toBe('searching');
    });
  });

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
});
