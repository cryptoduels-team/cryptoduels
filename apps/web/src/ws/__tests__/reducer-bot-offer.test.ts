/**
 * Bot-offer reducer properties (T2 consent, #8) — split out of
 * reducer.test.ts to stay under the staged token budget (20k/file).
 */
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { describe, expect, it } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type Action, type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

function wsMsg(msg: ServerMessage): Action {
  return { type: 'WS_MESSAGE', payload: msg };
}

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
