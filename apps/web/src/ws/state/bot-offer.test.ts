/**
 * T2 web side — constitution #8 consent (odd/tasks/bot-fallback-liveness.md S2).
 *
 * The `queue:bot_offered` message becomes `botOffer` state (CM.x family):
 * accepted via a `queue:bot_accepted` send, declined via `queue:leave`, or
 * silently expired client-side. Cleared by RESET / RESET_MATCH /
 * queue:joined (a new search) — a stale offer must never survive a new
 * pairing.
 */

import { describe, expect, it } from 'vitest';
import { gameReducer } from './game-reducer';
import { INITIAL_GAME_STATE } from './game-state';

describe('BO — queue:bot_offered (constitution #8)', () => {
  it('BO.1 — an offer during searching populates botOffer (with local deadline)', () => {
    const searching = gameReducer(INITIAL_GAME_STATE, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:joined',
        payload: { position: 1, tier: 1, gameType: 0 },
      } as never,
    });
    const state = gameReducer(searching, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:bot_offered',
        payload: { tier: 1, gameType: 0, expiresInMs: 30_000 },
      },
    });
    expect(state.botOffer).not.toBeNull();
    expect(state.botOffer?.tier).toBe(1);
    expect(state.botOffer?.gameType).toBe(0);
    // Local deadline derived from expiresInMs at receipt (~now + 30s).
    expect(state.botOffer!.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000) + 25);
    expect(state.botOffer!.expiresAt).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 31);
  });

  it('BO.2 — the offer does not disturb matchPhase (player stays visibly waiting)', () => {
    const searching = gameReducer(INITIAL_GAME_STATE, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:joined',
        payload: { position: 1, tier: 1, gameType: 0 },
      } as never,
    });
    const state = gameReducer(searching, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:bot_offered',
        payload: { tier: 1, gameType: 0, expiresInMs: 30_000 },
      },
    });
    expect(state.matchPhase).toBe('searching');
  });

  it('BO.3 — a fresh queue:joined (new search) clears a stale offer', () => {
    const searching = gameReducer(INITIAL_GAME_STATE, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:joined',
        payload: { position: 1, tier: 1, gameType: 0 },
      } as never,
    });
    const offered = gameReducer(searching, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:bot_offered',
        payload: { tier: 1, gameType: 0, expiresInMs: 30_000 },
      },
    });
    const rejoin = gameReducer(offered, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:joined',
        payload: { position: 2, tier: 2 },
      } as never,
    });
    expect(rejoin.botOffer).toBeNull();
  });

  it('BO.4 — RESET and RESET_MATCH clear the offer', () => {
    const searching = gameReducer(INITIAL_GAME_STATE, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:joined',
        payload: { position: 1, tier: 1, gameType: 0 },
      } as never,
    });
    const offered = gameReducer(searching, {
      type: 'WS_MESSAGE',
      payload: {
        type: 'queue:bot_offered',
        payload: { tier: 1, gameType: 0, expiresInMs: 30_000 },
      },
    });
    expect(gameReducer(offered, { type: 'RESET' }).botOffer).toBeNull();
    expect(gameReducer(offered, { type: 'RESET_MATCH' }).botOffer).toBeNull();
  });
});
