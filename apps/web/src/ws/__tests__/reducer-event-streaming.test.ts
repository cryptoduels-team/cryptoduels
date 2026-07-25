/**
 * WS Game Reducer — event streaming semantics.
 *
 * Tests covering buffering of out-of-order messages, idempotency against
 * duplicate messages, and bot offer transition semantics.
 *
 * Split from the original 1331 LoC reducer.test.ts (PR-B2).
 */

import { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WS Game Reducer — event streaming', () => {
  describe('chess:game_start buffering', () => {
    it('sets pendingGameStart from chess:game_start (matched phase + same duelId)', () => {
      // P4.4 R2 (Sonnet R2-5): chess:game_start now requires matchPhase=matched
      // AND activeDuelId === payload.duelId -- anti-replay guard against stale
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

    it('R.43 -- chess:game_start while idle: state unchanged (anti-replay)', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(chessGameStart({ duelId: '55' })));
      expect(next).toBe(INITIAL_GAME_STATE);
      expect(next.pendingGameStart).toBeNull();
    });

    it('R.44 -- chess:game_start while matched with DIFFERENT duelId: state unchanged', () => {
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '200',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };
      // Stale chess:game_start for previous duel 100 -- must be absorbed.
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

  describe('idempotency -- duplicate messages', () => {
    it('R.32 -- duplicate duel:resolved with same duelId -- state unchanged on 2nd', () => {
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      };

      // First duel:resolved -- transitions to resolved
      const resolvedPayload = duelResolved({
        duelId: '42',
        seed: '123',
        winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        gameType: GameType.COIN_FLIP,
      });
      const first = gameReducer(matched, wsMsg(resolvedPayload));
      expect(first.matchPhase).toBe('resolved');

      // Second identical duel:resolved -- should return same reference (no mutation)
      const second = gameReducer(first, wsMsg(resolvedPayload));
      expect(second).toBe(first); // exact same reference -- idempotent
    });

    it('R.33 -- duplicate match:found with same duelId -- state unchanged on 2nd', () => {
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

      // First match:found -- transitions to matched
      const first = gameReducer(searching, wsMsg(mf));
      expect(first.matchPhase).toBe('matched');

      // Second identical match:found -- should return same reference (no mutation)
      const second = gameReducer(first, wsMsg(mf));
      expect(second).toBe(first); // exact same reference -- idempotent
    });

    it('R.34 -- duplicate queue:joined -- stays in searching, no side effects', () => {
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

  describe('queue:bot_offered transitions', () => {
    it('R.CON.1 -- queue:bot_offered from searching transitions to offered + stores expiresInMs', () => {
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

    it('R.CON.2 -- queue:bot_offered ignored when matchPhase is idle (stale)', () => {
      const next = gameReducer(INITIAL_GAME_STATE, wsMsg(botOffered()));

      expect(next).toBe(INITIAL_GAME_STATE);
    });

    it('R.CON.3 -- queue:bot_offered ignored when matchPhase is pending (stale)', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'pending',
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(prev, wsMsg(botOffered()));

      expect(next).toBe(prev);
    });

    it('R.CON.4 -- queue:left from offered transitions to idle and clears botOfferExpiresInMs', () => {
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

    it('R.CON.5 -- match:pending from offered (accept path) transitions to pending', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'offered',
        botOfferExpiresInMs: 10_000,
        matchedGameType: GameType.COIN_FLIP,
        matchedTierId: 1,
      };

      const next = gameReducer(
        prev,
        wsMsg(matchPending({ tier: 1, gameType: GameType.COIN_FLIP })),
      );

      expect(next.matchPhase).toBe('pending');
      expect(next.botOfferExpiresInMs).toBeNull();
    });

    it('R.CON.6 -- RESET_MATCH from offered clears botOfferExpiresInMs', () => {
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
