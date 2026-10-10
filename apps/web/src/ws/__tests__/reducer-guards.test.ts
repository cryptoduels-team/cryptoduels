/**
 * WS Game Reducer — phase guards.
 *
 * All tests that verify the reducer discards stale or out-of-phase messages
 * (S11, P4.4, P4.4 R1, generic stale guards, match:pending guards).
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

describe('WS Game Reducer — phase guards', () => {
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
          resolutionSource: 'vrf',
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
          resolutionSource: 'vrf',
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
});
