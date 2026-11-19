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
import { describe, expect, it } from 'vitest';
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

// ── Tests ──────────────────────────────────────────────────────────────────

describe('gameState — commitRequired lifecycle', () => {
  it('CM.1 — INITIAL_GAME_STATE.commitRequired is null', () => {
    expect(INITIAL_GAME_STATE.commitRequired).toBeNull();
  });

  it('CM.2 — match:commit_required from searching populates commitRequired', () => {
    const state = searchingState();
    // Fixed absolute deadline on the wire — the reducer must store it verbatim,
    // with no client-clock arithmetic (L20/S20: clock skew). 1970000000 = year 2032.
    const wireExpiresAt = 1_970_000_000;
    const msg: ServerMessage = {
      type: 'match:commit_required',
      payload: {
        role: 'creator',
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresAt: wireExpiresAt,
      },
    };

    const next = gameReducer(state, wsMsg(msg));
    const cr = next.commitRequired;

    expect(cr).not.toBeNull();
    expect(cr?.opponent).toBe(msg.payload.opponent);
    expect(cr?.gameType).toBe(msg.payload.gameType);
    expect(cr?.tier).toBe(msg.payload.tier);
    // Stored verbatim from the wire — no Date.now() involved.
    expect(cr?.expiresAt).toBe(wireExpiresAt);
  });

  it('CM.9 — a pre-alias payload (expiresInMs only) derives the deadline', () => {
    // The mixed-version window is real (new web + old worker): the old worker
    // sends only the relative alias. The reducer derives the absolute
    // deadline from it so the countdown does not render NaN.
    const msg = {
      type: 'match:commit_required' as const,
      payload: {
        role: 'creator' as const,
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
        expiresInMs: 45_000,
      },
    };
    const before = Math.floor(Date.now() / 1000);
    const next = gameReducer(searchingState(), wsMsg(msg as unknown as ServerMessage));
    const after = Math.floor(Date.now() / 1000);

    expect(next.commitRequired).not.toBeNull();
    expect(next.commitRequired?.expiresAt).toBeGreaterThanOrEqual(before + 45);
    expect(next.commitRequired?.expiresAt).toBeLessThanOrEqual(after + 45);
  });

  it('CM.10 — a payload with no deadline fields at all stores 0 (renders 0:00, CTA disabled)', () => {
    const msg = {
      type: 'match:commit_required' as const,
      payload: {
        role: 'creator' as const,
        opponent: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`,
        gameType: 0,
        tier: 1,
      },
    };
    const next = gameReducer(searchingState(), wsMsg(msg as unknown as ServerMessage));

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
