/**
 * WS Game Reducer - core tests: initial state, basic transitions, RESET actions, passthrough.
 *
 * Split from the original 1331 LoC reducer.test.ts (PR-B2).
 * Other concerns live in sibling files:
 * - reducer-guards.test.ts (stale message guards, S11, P4.4)
 * - reducer-play-again.test.ts (play-again, rapid sequences, disconnect/reconnect)
 * - reducer-edge-cases.test.ts (cross-game, error, race, force_cancelled, chess buffering, idempotency, queue:bot_offered)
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

function matchCommitRequired(
  opts: { opponent?: `0x${string}`; gameType?: number; tier?: number } = {},
): ServerMessage {
  return {
    type: 'match:commit_required',
    payload: {
      role: 'creator',
      opponent: opts.opponent ?? '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      gameType: (opts.gameType ?? GameType.COIN_FLIP) as GameType,
      tier: opts.tier ?? 1,
      expiresAt: 1_970_000_000,
      expiresInMs: 45_000,
    },
  } as ServerMessage;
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
      resolutionSource: 'vrf',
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WS Game Reducer', () => {
  describe('initial state', () => {
    it('R.1 -- matchPhase is idle, activeDuelId and opponent are null', () => {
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

  describe('state machine transitions', () => {
    it('R.2 -- queue:joined sets searching, clears duelResult and lastError', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        duelResult: {
          duelId: '99',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
          resolutionSource: 'vrf',
        },
        lastError: WsErrorCode.INTERNAL_ERROR,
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

    it('R.3 -- queue:left after RESET_MATCH clears all match state', () => {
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

    it('R.4 -- match:pending sets pending phase', () => {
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

    it('R.5 -- match:found sets matched, activeDuelId, opponent, gameType', () => {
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
      // Fix 5 — matchmaking feedback hardening: match:found also clears
      // lastError so a transient error does not survive a confirmed match.
      expect(next.lastError).toBeNull();
    });

    it('R.5b -- match:found clears a previously-set lastError', () => {
      // Simulate: error arrives → lastError set, then match:found clears it.
      // Without this, derivePhase renders "error" after a confirmed match.
      let s: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        lastError: WsErrorCode.RATE_LIMITED,
      };
      s = gameReducer(s, wsMsg(matchFound({ duelId: '50' }))); // → matched, lastError cleared
      expect(s.matchPhase).toBe('matched');
      expect(s.lastError).toBeNull();
    });

    it('R.6 -- duel:resolving sets resolving phase', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '42' };
      const next = gameReducer(prev, wsMsg(duelResolving('42')));

      expect(next.matchPhase).toBe('resolving');
    });

    it('R.7 -- duel:resolved sets resolved phase and duelResult', () => {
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
        resolutionSource: 'vrf',
      });
    });

    it('R.8 -- duel:cancelled resets to idle and clears match state', () => {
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

    it('R.8b -- duel:cancelled with no active duel (pre-match compensation) returns to searching', () => {
      // Saga compensation after a failed createDuel: it re-queues the player
      // server-side and emits duel:cancelled (duelId "0"). With activeDuelId
      // null we were never in a duel -- return to 'searching' so the elapsed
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

    it('R.8c -- after a pre-match cancel->searching, a retry match:pending is accepted', () => {
      // The whole point of R.8b: the server re-queues + reschedules the bot,
      // which emits a fresh match:pending. The phase guard accepts it only
      // from 'searching'/'offered' -- proving the retry is no longer discarded.
      let s: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'pending', activeDuelId: null };
      s = gameReducer(s, wsMsg(duelCancelled('0')));
      expect(s.matchPhase).toBe('searching');
      s = gameReducer(s, wsMsg(matchPending({ tier: 1 })));
      expect(s.matchPhase).toBe('pending');
    });

    it('R.8d -- duel:cancelled while idle (user cancelled, RESET_MATCH) is absorbed', () => {
      // Race: the player hits cancel during 'pending' (RESET_MATCH -> idle,
      // navigating to /lobby) while the saga's createDuel was already in flight.
      // The in-flight failure emits a delayed duel:cancelled (activeDuelId still
      // null). The reducer MUST NOT resurrect the player into 'searching' -- they
      // explicitly cancelled. Recovery to 'searching' applies only to pre-match
      // phases (pending/offered), never idle.
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'idle', activeDuelId: null };
      const next = gameReducer(prev, wsMsg(duelCancelled('0')));

      expect(next).toBe(prev); // absorbed -- strict reference, no state change
    });

    it('R.8e -- bot saga sequence: commit_required reaches the CTA even after any pre-commit message', () => {
      // B2 (enterprise-review #1749, sprint/bot-liveness-and-commit-ux/8a298d5):
      // the saga announces the pairing (match:pending), then sends
      // match:commit_required. The commit guard accepted the message only from
      // 'searching', so the bot-path commit was DROPPED and the CTA never
      // rendered. INV-MonotonicMatchPhase forbids pending->searching, so the
      // guard accepts commit_required from every pre-commit phase instead.
      // The saga no longer sends match:pending (T1 removes the step), but the
      // reducer must survive ANY pre-commit announcement (offer, pending,
      // requeue) without dropping the commit.
      let s: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      s = gameReducer(s, wsMsg(matchPending({ tier: 1 })));
      expect(s.matchPhase).toBe('pending');

      s = gameReducer(s, wsMsg(matchCommitRequired({ tier: 1 })));
      expect(s.commitRequired).not.toBeNull();
      expect(s.commitRequired?.opponent).toBe('0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB');
    });
  });

  describe('RESET_MATCH action', () => {
    it('R.9 -- resets matchPhase to idle, clears activeDuelId and opponent', () => {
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

    it('R.10 -- RESET_MATCH does NOT clear duelResult (design choice)', () => {
      const prev: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        duelResult: {
          duelId: '42',
          seed: '1',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: 0,
          resolutionSource: 'vrf',
        },
      };
      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      // duelResult is intentionally preserved -- allows result screen to read it after reset
      expect(next.duelResult).toEqual(prev.duelResult);
    });

    it('R.11 -- RESET_MATCH after resolved goes back to idle', () => {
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
          resolutionSource: 'vrf',
        },
      };
      const next = gameReducer(prev, { type: 'RESET_MATCH' });

      expect(next.matchPhase).toBe('idle');
      expect(next.activeDuelId).toBeNull();
      expect(next.opponent).toBeNull();
    });
  });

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
          resolutionSource: 'vrf',
        },
        lastError: WsErrorCode.INTERNAL_ERROR,
      };
      const next = gameReducer(prev, { type: 'RESET' });
      expect(next).toEqual(INITIAL_GAME_STATE);
    });
  });

  // ---------------------------------------------------------------------------
  // Property #9 (REVERSED by T2): bot consent is BACK — queue:bot_offered is
  // a real message again, but it must NOT change matchPhase. The old
  // "no consent phase" contract survives as: the offer never disturbs the
  // visible waiting state; the decision lives in `botOffer` (bot-offer.test.ts).
  // ---------------------------------------------------------------------------

  describe('Property #9: bot offer never disturbs matchPhase (consent restored, T2)', () => {
    it('BOT.1 — queue:bot_offered updates botOffer only, matchPhase stays searching', () => {
      const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
      const next = gameReducer(
        prev,
        wsMsg({
          type: 'queue:bot_offered',
          payload: { tier: 1, gameType: 0, expiresInMs: 30_000 },
        } as unknown as ServerMessage),
      );

      expect(next.matchPhase).toBe('searching');
      expect(next.botOffer).not.toBeNull();
      expect(next.botOffer?.tier).toBe(1);
    });

    it('BOT.2 — matchPhase is never "offered" after consent removal', () => {
      // Verify that no valid ServerMessage can transition matchPhase to "offered"
      // since the type no longer exists in the ServerMessage union.
      const phases: Array<GameState['matchPhase']> = [
        'idle',
        'searching',
        'pending',
        'matched',
        'resolving',
        'resolved',
      ];
      for (const phase of phases) {
        const prev: GameState = { ...INITIAL_GAME_STATE, matchPhase: phase };
        // A queue:joined in a non-searching phase is absorbed by the guard.
        const next = gameReducer(
          prev,
          wsMsg({
            type: 'queue:joined',
            correlationId: 'cid',
            payload: { position: 1, tier: 1 },
          } as unknown as ServerMessage),
        );
        if (phase === 'idle' || phase === 'resolved') {
          expect(next.matchPhase).toBe('searching');
        } else {
          expect(next.matchPhase).toBe(phase);
        }
      }
    });
  });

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
