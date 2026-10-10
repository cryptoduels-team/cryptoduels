/**
 * WS Game Reducer — play-again lifecycle + reconnection.
 *
 * Tests covering the play-again flow, rapid play-again sequences,
 * and disconnect/reconnect state transitions.
 *
 * Split from the original 1331 LoC reducer.test.ts (PR-B2).
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { describe, expect, it } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type Action, type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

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
      resolutionSource: 'vrf',
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WS Game Reducer — play-again + reconnect', () => {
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
          resolutionSource: 'vrf',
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
          resolutionSource: 'vrf',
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
          resolutionSource: 'vrf',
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
  // G14: Play-again instant re-match race (adversarial ordering)
  // -----------------------------------------------------------------------
  describe('play-again instant re-match race', () => {
    it('R.29 — FRESH match:found arrives BEFORE queue:joined in the play-again idle window', () => {
      // Simulate the production race:
      // 1. Player finishes duel → resolved
      // 2. handlePlayAgain → RESET_MATCH → matchPhase='idle', lastDuelId='42'
      // 3. Server matches INSTANTLY → match:found{duelId:'43'} arrives BEFORE queue:joined
      // Expected: reducer ACCEPTS the fresh match (new duelId), not dropped
      const resolved: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'resolved',
        activeDuelId: '42',
        opponent: '0x1111111111111111111111111111111111111111',
        duelResult: {
          duelId: '42',
          seed: '999',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: GameType.COIN_FLIP,
          resolutionSource: 'vrf',
        },
        lastDuelId: '42',
      };

      // Step 1: RESET_MATCH (handlePlayAgain) → idle, lastDuelId preserved
      const afterReset = gameReducer(resolved, { type: 'RESET_MATCH' });
      expect(afterReset.matchPhase).toBe('idle');
      expect(afterReset.activeDuelId).toBeNull();
      expect(afterReset.lastDuelId).toBe('42'); // preserved through play-again

      // Step 2: FRESH match:found arrives BEFORE queue:joined (the race window)
      const afterMatchFound = gameReducer(
        afterReset,
        wsMsg(matchFound({ duelId: '43', opponent: '0x2222222222222222222222222222222222222222' })),
      );

      // Must be ACCEPTED — new duelId, came from a resolved duel (play-again context)
      expect(afterMatchFound.matchPhase).toBe('matched');
      expect(afterMatchFound.activeDuelId).toBe('43');
      expect(afterMatchFound.opponent).toBe('0x2222222222222222222222222222222222222222');

      // Regression (adversarial LOW 1b): the PRIOR duel's result must NOT leak
      // into the new matched state. The normal play-again path clears duelResult
      // via queue:joined; the idle-window accept path skips queue:joined, so
      // match:found itself must clear it — otherwise a future consumer reading
      // ws.duelResult without checking matchPhase would see duel 42's outcome.
      expect(afterMatchFound.duelResult).toBeNull();
    });

    it('R.30 — queue:joined arriving AFTER the fast match:found still works', () => {
      // Continuation of R.29: after match:found was accepted in idle window,
      // queue:joined arrives (server echo). It must not overwrite the matched state.
      const afterMatchFound: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '43',
        lastDuelId: '42',
        opponent: '0x2222222222222222222222222222222222222222',
      };

      // queue:joined arrives late — must be ignored (not searching/idle/resolved)
      const afterJoin = gameReducer(
        afterMatchFound,
        wsMsg(queueJoined({ gameType: GameType.COIN_FLIP, tier: 1 })),
      );
      // queue:joined guard: matchPhase !== idle/searching/resolved → absorbed
      expect(afterJoin).toBe(afterMatchFound);
      expect(afterJoin.matchPhase).toBe('matched');
      expect(afterJoin.activeDuelId).toBe('43');
    });

    it('R.31 — STALE match:found (same duelId as resolved duel) in idle is DROPPED', () => {
      // During play-again window: if a match:found with the SAME duelId as the
      // previous duel arrives (impossible in practice but must be guarded), drop it.
      const afterReset: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'idle',
        activeDuelId: null,
        lastDuelId: '42', // previous duel
      };

      const afterStale = gameReducer(
        afterReset,
        wsMsg(matchFound({ duelId: '42' })), // same duelId = stale
      );

      expect(afterStale).toBe(afterReset); // same reference — absorbed
      expect(afterStale.matchPhase).toBe('idle');
      expect(afterStale.activeDuelId).toBeNull();
    });

    it('R.22 preserved — match:found after RESET (disconnect, no prior duel) is STILL IGNORED', () => {
      // Original R.22 scenario must be unchanged: RESET from searching (no activeDuelId,
      // no lastDuelId) → idle → stale match:found arrives → must be dropped.
      const searching: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'searching',
        matchedGameType: GameType.COIN_FLIP,
        // lastDuelId: null (no prior resolved duel)
      };

      const afterReset = gameReducer(searching, { type: 'RESET' });
      expect(afterReset.matchPhase).toBe('idle');
      expect(afterReset.lastDuelId).toBeNull(); // RESET clears everything

      const afterStale = gameReducer(afterReset, wsMsg(matchFound({ duelId: '50' })));

      // Must be dropped — R.22 contract preserved
      expect(afterStale).toBe(afterReset);
      expect(afterStale.matchPhase).toBe('idle');
      expect(afterStale.activeDuelId).toBeNull();
    });

    it('R.32 — lastDuelId is set when duel:resolved completes', () => {
      // Verify lastDuelId is populated correctly during the normal duel lifecycle
      const matched: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: 'matched',
        activeDuelId: '42',
        opponent: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      };

      const afterResolving = gameReducer(matched, wsMsg(duelResolving('42')));
      const afterResolved = gameReducer(
        afterResolving,
        wsMsg(duelResolved({ duelId: '42', winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })),
      );

      expect(afterResolved.matchPhase).toBe('resolved');
      expect(afterResolved.lastDuelId).toBe('42');
    });
  });
});
