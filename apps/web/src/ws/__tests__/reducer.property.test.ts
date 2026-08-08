/**
 * Property-based invariants for `gameReducer` — §5 of `docs/MATCHMAKING-WS-CONSTITUTION.md`.
 * fast-check 4.7. 5 INV-X / 5 it() blocks.
 *
 * Adds quantitative guarantees on top of the 36 example tests in `reducer.test.ts`.
 * Property tests certify the reducer satisfies the FOUR class invariants that
 * cannot be expressed as point examples:
 *
 *   1. INV-StaleAbsorbing — stale-state messages return same reference.
 *   2. INV-Idempotence — `r(r(s, m), m) === r(s, m)` for terminal-ish messages.
 *   3. INV-ResetIsTotalClear — RESET equals INITIAL_GAME_STATE for any input.
 *   4. INV-NoUndefinedFields — all GameState keys are defined post-reduce.
 *   5. INV-MonotonicMatchPhase — phase never regresses except via reset path.
 *
 * @security The reducer is the single source of truth for client-side
 *   match state. A regression that allowed `idle → resolved` from a stale
 *   message (no active duel) would freeze the UI in a fake "you won" state
 *   without an on-chain anchor — fund-display divergence.
 */

import { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import {
  type Action,
  type GameState,
  INITIAL_GAME_STATE,
  type MatchPhase,
} from '@/ws/state/game-state';

// ─── Arbitrary builders ──────────────────────────────────────────────────

// Build a 40-char hex address from a 20-byte Uint8Array.
// Using fc.uint8Array keeps the arbitrary inside the supported API surface
// of fast-check 4.7 (`hexaString` was removed); the per-byte pad-to-2
// guarantees exactly 40 hex chars after the `0x` prefix.
const arbAddress = fc.uint8Array({ minLength: 20, maxLength: 20 }).map((bytes) => {
  let hex = '';
  for (const b of bytes) hex += b.toString(16).padStart(2, '0');
  return `0x${hex}` as `0x${string}`;
});

const arbGameType = fc.constantFrom<GameType>(
  GameType.COIN_FLIP,
  GameType.DICE,
  GameType.HIGHER_LOWER,
  GameType.CHESS,
  GameType.PONG,
);

const arbDuelId = fc.integer({ min: 1, max: 10_000 }).map((n) => String(n));
const arbTier = fc.integer({ min: 1, max: 4 });
const arbPosition = fc.integer({ min: 1, max: 100 });
const arbSeed = fc.bigInt({ min: 0n, max: 1_000_000n }).map((n) => String(n));

// L1 fix (P4.4 R1): include `error`, `duel:force_cancelled`, `chess:game_start`
// so INV-MonotonicMatchPhase actually exercises every reachable action — the
// reducer handles all three and INV-MonotonicMatchPhase claims to cover them.
const arbErrorCode = fc.constantFrom(
  'QUEUE_FULL' as const,
  'ALREADY_IN_QUEUE' as const,
  'ALREADY_IN_DUEL' as const,
  'INVALID_TIER' as const,
  'INSUFFICIENT_BALANCE' as const,
  'RATE_LIMITED' as const,
  'INTERNAL_ERROR' as const,
);
const arbForceCancelReason = fc.constantFrom('timeout' as const, 'emergency' as const);

const arbServerMessage: fc.Arbitrary<ServerMessage> = fc.oneof(
  fc.tuple(arbGameType, arbTier, arbPosition).map<ServerMessage>(([gt, tier, position]) => ({
    type: 'queue:joined',
    correlationId: 'cid',
    payload: { gameType: gt, tier, position },
  })),
  fc.constantFrom<ServerMessage>({ type: 'queue:left' }),
  fc.tuple(arbGameType, arbTier).map<ServerMessage>(([gt, tier]) => ({
    type: 'match:pending',
    payload: { gameType: gt, tier },
  })),
  fc.tuple(arbDuelId, arbAddress, arbGameType).map<ServerMessage>(([duelId, opponent, gt]) => ({
    type: 'match:found',
    correlationId: 'cid',
    payload: { duelId, opponent, gameType: gt, entryAmount: '5000000' },
  })),
  arbDuelId.map<ServerMessage>((duelId) => ({
    type: 'duel:resolving',
    payload: { duelId },
  })),
  fc
    .tuple(arbDuelId, arbSeed, arbAddress, arbGameType)
    .map<ServerMessage>(([duelId, seed, winner, gt]) => ({
      type: 'duel:resolved',
      correlationId: 'cid',
      payload: { duelId, seed, winner, gameType: gt },
    })),
  arbDuelId.map<ServerMessage>((duelId) => ({
    type: 'duel:cancelled',
    correlationId: 'cid',
    payload: { duelId, reason: 'opponent_left' },
  })),
  // L1 additions:
  arbErrorCode.map<ServerMessage>((code) => ({
    type: 'error',
    payload: { code },
  })),
  fc.tuple(arbDuelId, arbForceCancelReason).map<ServerMessage>(([duelId, reason]) => ({
    type: 'duel:force_cancelled',
    payload: { duelId, reason },
  })),
  fc.tuple(arbDuelId, arbAddress).map<ServerMessage>(([duelId, opponentAddress]) => ({
    type: 'chess:game_start',
    correlationId: 'cid',
    payload: { duelId, color: 'white', opponentAddress, timeMs: 600000 },
  })),
  fc
    .tuple(arbGameType, arbTier, fc.integer({ min: 1_000, max: 60_000 }))
    .map<ServerMessage>(([gt, tier, timeoutMs]) => ({
      type: 'queue:bot_offered',
      payload: { gameType: gt, tier, timeoutMs },
    })),
);

const arbAction: fc.Arbitrary<Action> = fc.oneof(
  arbServerMessage.map<Action>((m) => ({ type: 'WS_MESSAGE', payload: m })),
  fc.constantFrom<Action>(
    { type: 'RESET' },
    { type: 'RESET_MATCH' },
    { type: 'CLEAR_PENDING_GAME_START' },
    { type: 'CLEAR_FORCE_CANCELLED' },
  ),
);

// Reachable state via legal sequence of actions from INITIAL_GAME_STATE.
// More realistic than fc.record building arbitrary garbage states.
const arbReachableState: fc.Arbitrary<GameState> = fc
  .array(arbAction, { minLength: 0, maxLength: 12 })
  .map((actions) => actions.reduce((s, a) => gameReducer(s, a), INITIAL_GAME_STATE));

// Phases ordered by progression — used by INV-MonotonicMatchPhase to compare.
const PHASE_ORDER: Record<MatchPhase, number> = {
  idle: 0,
  searching: 1,
  offered: 2,
  pending: 3,
  matched: 4,
  resolving: 5,
  resolved: 6,
};

/**
 * Build a state in a "legitimate source phase" for `duel:resolved` (matched
 * or resolving) with a known `activeDuelId`. Used by INV-Idempotence
 * sub-properties B and C.
 */
function buildResolvedSourceState(phase: MatchPhase, activeDuelId: string): GameState {
  return {
    ...INITIAL_GAME_STATE,
    matchPhase: phase,
    activeDuelId,
    opponent: '0x1111111111111111111111111111111111111111',
  };
}

describe('gameReducer · property-based invariants', () => {
  // ─── INV-StaleAbsorbing ───────────────────────────────────────────────
  //
  // For ANY action that the reducer recognises as "stale-for-this-phase",
  // it MUST return the SAME REFERENCE (not a deep-equal clone). The
  // example tests cover specific cases (R.12, R.22, R.29..R.31, R.35..R.37);
  // the property test certifies the rule across every reachable state.
  //
  // Stale predicates encoded here MIRROR the reducer (kept in lockstep —
  // changes to the reducer require updating this oracle).

  it('INV-StaleAbsorbing — stale messages return strictly the same reference', () => {
    fc.assert(
      fc.property(arbReachableState, arbServerMessage, (state, msg) => {
        const isStale = (() => {
          switch (msg.type) {
            case 'queue:joined':
              return (
                state.matchPhase !== 'idle' &&
                state.matchPhase !== 'resolved' &&
                state.matchPhase !== 'searching'
              );
            case 'queue:left':
              return state.matchPhase !== 'idle' && state.matchPhase !== 'offered';
            case 'queue:bot_offered':
              return state.matchPhase !== 'searching';
            case 'match:pending':
              return state.matchPhase !== 'searching' && state.matchPhase !== 'offered';
            case 'match:found':
              // 'idle' is stale only when lastDuelId is null (disconnect case,
              // no prior resolved duel this session) or duelId matches the prior
              // resolved duel. When lastDuelId is set and duelId is fresh,
              // the reducer accepts it (play-again instant re-match window).
              if (state.matchPhase === 'idle') {
                return state.lastDuelId === null || msg.payload.duelId === state.lastDuelId;
              }
              return state.matchPhase === 'resolving' || state.matchPhase === 'resolved';
            case 'duel:resolving':
              return state.matchPhase !== 'matched';
            case 'duel:resolved':
              // Sonnet-F1 fix (P4.4 R1): only `matched` and `resolving` are
              // legitimate transition sources. Pre-`matched` phases have no
              // `activeDuelId` — accepting `resolved` there would set
              // `duelResult` for an untracked duel (fund-display divergence).
              return state.matchPhase !== 'matched' && state.matchPhase !== 'resolving';
            default:
              return false;
          }
        })();

        const next = gameReducer(state, { type: 'WS_MESSAGE', payload: msg });
        if (isStale) {
          // Strict referential equality — the reducer SHOULD short-circuit.
          expect(next).toBe(state);
        }
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-Idempotence ──────────────────────────────────────────────────
  //
  // Applying the same `match:found` or `duel:resolved` twice with the same
  // payload SHOULD return the same reference on the second application
  // (the reducer guards on duelId equality). The example tests R.32 and
  // R.33 cover specific transitions; the property certifies it across
  // every reachable predecessor that ACCEPTS the first message.

  it('INV-Idempotence — duplicate match:found / duel:resolved is a no-op on the second apply', () => {
    // Sub-property A: match:found from a pre-match state (always transitions,
    // never silently no-ops). Sonnet-F3 fix (P4.4 R1): without `fc.pre` this
    // property degenerated whenever `arbReachableState` landed on `idle` —
    // `match:found` was absorbed and the assertion never ran.
    fc.assert(
      fc.property(
        arbReachableState,
        fc
          .tuple(arbDuelId, arbAddress, arbGameType)
          .map<ServerMessage>(([duelId, opponent, gt]) => ({
            type: 'match:found',
            correlationId: 'cid',
            payload: { duelId, opponent, gameType: gt, entryAmount: '5000000' },
          })),
        (state, msg) => {
          // Force a state where match:found will actually transition.
          fc.pre(
            state.matchPhase === 'searching' ||
              state.matchPhase === 'pending' ||
              state.matchPhase === 'matched',
          );
          const first = gameReducer(state, { type: 'WS_MESSAGE', payload: msg });
          // Skip the matched+sameDuelId idempotency case (the property still
          // holds — second === first — but the SUT path is "first === state",
          // not "first transitions then second is absorbed"; covered by the
          // example test R.33).
          if (first === state) return;
          const second = gameReducer(first, { type: 'WS_MESSAGE', payload: msg });
          expect(second).toBe(first);
        },
      ),
      { numRuns: 100 },
    );

    // Sub-property C (R2-2 fix): different-duelId stale absorbing.
    // Sonnet R2 caught that sub-property B sets `activeDuelId === payload.duelId`
    // by construction — it never explored the case where the client's active
    // duelId differs from the incoming `duel:resolved` payload. R2-1 added the
    // duelId guard; this property certifies its behavior across both
    // legitimate source phases.
    fc.assert(
      fc.property(
        fc.constantFrom<MatchPhase>('matched', 'resolving'),
        arbDuelId,
        fc
          .tuple(arbDuelId, arbSeed, arbAddress, arbGameType)
          .map<ServerMessage>(([duelId, seed, winner, gt]) => ({
            type: 'duel:resolved',
            correlationId: 'cid',
            payload: { duelId, seed, winner, gameType: gt },
          })),
        (phase, activeDuelId, msg) => {
          // Force a different duelId so the R2-1 guard fires.
          fc.pre(msg.type === 'duel:resolved' && activeDuelId !== msg.payload.duelId);
          const state = buildResolvedSourceState(phase, activeDuelId);
          // Different duelId during matched/resolving: the reducer MUST absorb
          // the message to prevent fund-display divergence (stale `winner`
          // overwriting `duelResult` for a duelId the user is no longer playing).
          const next = gameReducer(state, { type: 'WS_MESSAGE', payload: msg });
          expect(next).toBe(state);
        },
      ),
      { numRuns: 100 },
    );

    // Sub-property B: duplicate duel:resolved from a legitimate source.
    // Sonnet-F2 fix (P4.4 R1): the previous test description claimed coverage
    // of duel:resolved but the body only exercised match:found. Add explicit
    // coverage for the resolved-with-same-duelId idempotency guard.
    //
    // Build the legitimate-source state DIRECTLY (instead of `fc.pre` over
    // `arbReachableState`) — `matched`/`resolving` are reached only ~3% of
    // the time via the random action sequence, which made `fc.pre` blow up
    // the skip budget at ~10000 rejections / 100 runs.
    fc.assert(
      fc.property(
        fc.constantFrom<MatchPhase>('matched', 'resolving'),
        fc
          .tuple(arbDuelId, arbSeed, arbAddress, arbGameType)
          .map<ServerMessage>(([duelId, seed, winner, gt]) => ({
            type: 'duel:resolved',
            correlationId: 'cid',
            payload: { duelId, seed, winner, gameType: gt },
          })),
        (phase, msg) => {
          const activeDuelId = msg.type === 'duel:resolved' ? msg.payload.duelId : '0';
          const state = buildResolvedSourceState(phase, activeDuelId);
          const first = gameReducer(state, { type: 'WS_MESSAGE', payload: msg });
          // First apply MUST transition (legitimate source + accepting payload).
          expect(first).not.toBe(state);
          expect(first.matchPhase).toBe('resolved');
          // Now in `resolved` with the same duelId — second apply MUST be a no-op.
          const second = gameReducer(first, { type: 'WS_MESSAGE', payload: msg });
          expect(second).toBe(first);
        },
      ),
      { numRuns: 100 },
    );
  });

  // ─── INV-ResetIsTotalClear ────────────────────────────────────────────
  //
  // RESET MUST return EXACTLY `INITIAL_GAME_STATE`, regardless of the
  // input state. This is the recovery contract — UI components rely on it
  // to clear all phase, duel, error and buffered fields in one shot after
  // a wallet disconnect or session replacement.

  it('INV-ResetIsTotalClear — gameReducer(any, RESET) deep-equals INITIAL_GAME_STATE', () => {
    fc.assert(
      fc.property(arbReachableState, (state) => {
        const next = gameReducer(state, { type: 'RESET' });
        expect(next).toEqual(INITIAL_GAME_STATE);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-NoUndefinedFields ────────────────────────────────────────────
  //
  // After any reduce call, every key declared on `GameState` is defined
  // (not `undefined`). `null` is a valid value — the contract is "no
  // undefined keys", which would crash deep-equal comparisons and React
  // rendering ("cannot read property of undefined").

  it('INV-NoUndefinedFields — all GameState keys are defined post-reduce', () => {
    // Derive the key set from INITIAL_GAME_STATE (typed `GameState`, so TS
    // guarantees it carries every field) instead of a hand-maintained list.
    // A manual list silently drifts when GameState grows — it had already lost
    // botOfferExpiresInMs, pendingPongGameStart and pongOpponentDisconnect.
    // Deriving here makes the oracle self-complete and drift-proof.
    const REQUIRED_KEYS = Object.keys(INITIAL_GAME_STATE) as ReadonlyArray<keyof GameState>;
    fc.assert(
      fc.property(arbReachableState, arbAction, (state, action) => {
        const next = gameReducer(state, action);
        for (const key of REQUIRED_KEYS) {
          expect(next[key], `key ${String(key)} is undefined after reduce`).not.toBeUndefined();
        }
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-MonotonicMatchPhase ──────────────────────────────────────────
  //
  // `matchPhase` MUST progress monotonically along the legal path
  //   idle → searching → pending → matched → resolving → resolved
  // EXCEPT for the explicit reset path: any of `RESET`, `RESET_MATCH`,
  // `duel:cancelled`, `duel:force_cancelled`, or an `error` during
  // `searching` MAY drop the phase backwards.
  //
  // Why it matters: a regression that let `match:pending` arrive during
  // `matched` and overwrite the phase to `pending` would lose the
  // duelId/opponent. INV-StaleAbsorbing covers that specific case; this
  // property certifies the global ordering invariant across every action.

  it('RESET_MATCH clears lastError so a stale error does not leak into the next attempt', () => {
    // Regression test for R2 finding HIGH-1: derivePhase() in LiveMatchmaking
    // maps any non-null lastError to 'error'. If RESET_MATCH did not clear it,
    // re-entering matchmaking after a transient error (RATE_LIMITED, QUEUE_FULL,
    // etc.) would freeze the user on the previous attempt's error UI.
    const stateWithError: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'searching',
      lastError: 'RATE_LIMITED',
    };

    const next = gameReducer(stateWithError, { type: 'RESET_MATCH' });

    expect(next.lastError).toBeNull();
    expect(next.matchPhase).toBe('idle');
  });

  it('INV-MonotonicMatchPhase — phase only regresses through explicit reset or play-again paths', () => {
    fc.assert(
      fc.property(arbReachableState, arbAction, (state, action) => {
        const next = gameReducer(state, action);
        const prev = PHASE_ORDER[state.matchPhase];
        const after = PHASE_ORDER[next.matchPhase];

        if (after >= prev) return; // monotonic progress — always allowed

        // Regression is allowed only via these named paths:
        //  - RESET / RESET_MATCH       → any → idle (recovery)
        //  - duel:cancelled            → any → idle (opponent left)
        //  - duel:force_cancelled      → any → idle (reaper)
        //  - error during searching    → searching → idle (queue:join failed)
        //  - queue:joined from resolved  → resolved → searching (play-again)
        //  - queue:joined from searching → searching → searching (no actual regression
        //    in PHASE_ORDER but covered by the strict `after >= prev` short-circuit)
        //  - queue:left from offered       → offered → idle (bot offer declined /
        //    timer expired — legitimate Property #8 server flow)
        const isLegitRegression =
          action.type === 'RESET' ||
          action.type === 'RESET_MATCH' ||
          (action.type === 'WS_MESSAGE' &&
            (action.payload.type === 'duel:cancelled' ||
              action.payload.type === 'duel:force_cancelled' ||
              (action.payload.type === 'error' && state.matchPhase === 'searching') ||
              (action.payload.type === 'queue:joined' && state.matchPhase === 'resolved') ||
              (action.payload.type === 'queue:left' && state.matchPhase === 'offered')));
        expect(isLegitRegression).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
