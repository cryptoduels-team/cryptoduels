/**
 * game-state — tests for the `match:commit_required` path.

 * Covers:
 *   - commitRequired starts null
 *   - match:commit_required populates commitRequired (from 'searching' only)
 *   - stale match:commit_required (from matched/resolving) is absorbed
 *   - match:found clears commitRequired
 *   - error during searching clears commitRequired
 *   - RESET_MATCH and RESET clear commitRequired
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

function wsMsg(payload: ServerMessage) {
  return { type: 'WS_MESSAGE', payload } as const;
}

// ── Searching state helper ─────────────────────────────────────────────────

function searchingState(): GameState {
  return {
    ...INITIAL_GAME_STATE,
    matchPhase: 'searching',
  };
}

function commitMsg(payload?: { expiresAt?: number; expiresInMs?: number }): ServerMessage {
  return {
    type: 'match:commit_required',
    payload: {
      role: 'creator',
      opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
      gameType: 0,
      tier: 1,
      ...(payload ?? {}),
    },
  } as ServerMessage;
}

// ── Tests ──────────────────────────────────────────────────────────────────

afterEach(() => {
  vi.useRealTimers();
});

describe('gameState — commitRequired lifecycle', () => {
  it('CM.1 — INITIAL_GAME_STATE.commitRequired is null', () => {
    expect(INITIAL_GAME_STATE.commitRequired).toBeNull();
  });

  it('CM.2 — match:commit_required from searching populates commitRequired', () => {
    const state = searchingState();
    // The wire deadline is server clock; the reducer derives a LOCAL deadline
    // at message receipt so the CTA gate survives a skewed client clock. The
    // worker sends both fields during the alias window; the relative window
    // wins because it is immune to clock skew (both instants use the client
    // clock). 1970000000 = year 2032, far ahead on every client clock.
    const wireExpiresAt = 1_970_000_000;
    const msg: ServerMessage = {
      type: 'match:commit_required',
      payload: {
        role: 'creator',
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: wireExpiresAt,
        expiresInMs: 45_000,
      },
    };

    const before = Math.floor(Date.now() / 1000);
    const next = gameReducer(state, wsMsg(msg));
    const after = Math.floor(Date.now() / 1000);
    const cr = next.commitRequired;

    expect(cr).not.toBeNull();
    expect(cr?.opponent).toBe(msg.payload.opponent);
    expect(cr?.gameType).toBe(msg.payload.gameType);
    expect(cr?.tier).toBe(msg.payload.tier);
    // Local deadline: receipt instant + the relative window — NOT the wire
    // value verbatim (it is in the past on a skewed clock and would
    // permanently disable the create-duel CTA).
    expect(cr?.expiresAt).toBeGreaterThanOrEqual(before + 45);
    expect(cr?.expiresAt).toBeLessThanOrEqual(after + 45);
    expect(cr?.expiresAt).toBeGreaterThan(after); // positive window remains
  });

  it('CM.9 — a pre-alias payload (expiresInMs only) derives the deadline', () => {
    // The mixed-version window is real (new web + old worker): the old worker
    // sends only the relative alias. The reducer derives the local deadline
    // from it so the countdown does not render NaN.
    const msg = commitMsg({ expiresInMs: 45_000 });
    const before = Math.floor(Date.now() / 1000);
    const next = gameReducer(searchingState(), wsMsg(msg));
    const after = Math.floor(Date.now() / 1000);

    expect(next.commitRequired).not.toBeNull();
    expect(next.commitRequired?.expiresAt).toBeGreaterThanOrEqual(before + 45);
    expect(next.commitRequired?.expiresAt).toBeLessThanOrEqual(after + 45);
  });

  it('CM.11 — a skewed-ahead client clock keeps a fresh commit_required actionable', () => {
    // Phone clocks run minutes ahead. The worker sends both fields during the
    // alias window; storing the absolute server deadline verbatim makes it
    // already past at first render → the create-duel CTA (the only action that
    // creates the duel) is disabled forever while the sweeper keeps re-pairing
    // the player. The relative window is skew-immune (both instants use the
    // client clock), so it wins when present; deriving locally cancels the skew.
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 10 * 60_000); // +10 min

    const skewedNow = Math.floor(Date.now() / 1000);
    // Server clock ≈ 10 min behind the client; the server's fresh 45s deadline
    // is already in the past on this client's clock.
    const serverNow = skewedNow - 10 * 60;
    const next = gameReducer(
      searchingState(),
      wsMsg(commitMsg({ expiresAt: serverNow + 45, expiresInMs: 45_000 })),
    );

    vi.useRealTimers();
    // The stored deadline must still yield a positive window on the skewed
    // clock (before the fix it was the verbatim server deadline: ≤ 0 remaining).
    expect(next.commitRequired?.expiresAt).toBeGreaterThanOrEqual(skewedNow + 45);
  });

  it('CM.10 — a payload with no deadline fields at all stores 0 (renders 0:00, CTA disabled)', () => {
    const next = gameReducer(searchingState(), wsMsg(commitMsg()));

    expect(next.commitRequired).not.toBeNull();
    // 0 is the honest floor: the window is already over, so the UI shows
    // 0:00 and disables the create-duel CTA instead of a misleading countdown.
    expect(next.commitRequired?.expiresAt).toBe(0);
  });

  it('CM.3 — match:commit_required from matched is absorbed', () => {
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'matched',
      activeDuelId: 'duel-1',
    };
    const msg: ServerMessage = {
      type: 'match:commit_required',
      payload: {
        role: 'joiner',
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: 1_970_000_000,
      },
    };

    const next = gameReducer(state, wsMsg(msg));
    expect(next.commitRequired).toBeNull();
    expect(next.matchPhase).toBe('matched');
  });

  it('CM.4 — match:found clears commitRequired', () => {
    const crExpires = Math.floor(Date.now() / 1000) + 60;
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'searching',
      commitRequired: {
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: crExpires,
      },
    };
    const msg: ServerMessage = {
      type: 'match:found',
      correlationId: 'c1',
      payload: {
        duelId: 'duel-abc',
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
        gameType: 0,
        entryAmount: '1000000',
      },
    };

    const next = gameReducer(state, wsMsg(msg));
    expect(next.commitRequired).toBeNull();
    expect(next.matchPhase).toBe('matched');
    expect(next.activeDuelId).toBe('duel-abc');
  });

  it('CM.5 — error during searching clears commitRequired', () => {
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'searching',
      commitRequired: {
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: Math.floor(Date.now() / 1000) + 60,
      },
    };

    const msg: ServerMessage = {
      type: 'error',
      payload: { code: 4001 },
    };

    const next = gameReducer(state, wsMsg(msg));
    expect(next.commitRequired).toBeNull();
    expect(next.lastError).toBe(4001);
  });

  it('CM.6 — RESET_MATCH clears commitRequired', () => {
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'searching',
      commitRequired: {
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: Math.floor(Date.now() / 1000) + 60,
      },
    };

    const next = gameReducer(state, { type: 'RESET_MATCH' });
    expect(next.commitRequired).toBeNull();
    expect(next.matchPhase).toBe('idle');
  });

  it('CM.7 — RESET clears commitRequired', () => {
    const state: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'searching',
      commitRequired: {
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: Math.floor(Date.now() / 1000) + 60,
      },
    };

    const next = gameReducer(state, { type: 'RESET' });
    expect(next.commitRequired).toBeNull();
    expect(next).toEqual(INITIAL_GAME_STATE);
  });

  it('CM.8 — match:commit_required sets opponent in state', () => {
    const state = searchingState();
    const opponent = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`;
    const msg: ServerMessage = {
      type: 'match:commit_required',
      payload: {
        role: 'creator',
        opponent,
        gameType: 3,
        tier: 2,
        expiresAt: 1_970_000_000,
      },
    };

    const next = gameReducer(state, wsMsg(msg));
    expect(next.opponent).toBe(opponent);
    expect(next.matchedGameType).toBe(3);
    expect(next.matchedTierId).toBe(2);
  });
});
