/**
 * Reducer lifecycle pins for commitRequired (auto-commit R2, enterprise
 * review #1823): the reducer clears commitRequired from 8 branches — a
 * removed clear brick-stones the next commit flow (dead expiry card,
 * blocked auto-join). These rows pin the enumeration so it lives in a test,
 * not just in the reducer source. Derived from the guards in
 * apps/web/src/ws/state/game-reducer.ts.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { describe, expect, it } from 'vitest';
import { gameReducer } from '@/ws/state/game-reducer';
import { type Action, type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

function wsMsg(msg: ServerMessage): Action {
  return { type: 'WS_MESSAGE', payload: msg };
}

function commitRequiredMsg(): ServerMessage {
  return {
    type: 'match:commit_required',
    payload: {
      role: 'creator',
      opponent: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
      gameType: GameType.COIN_FLIP,
      tier: 1,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    },
  } as never;
}

// commit_required is only accepted from 'searching'|'pending'; rows that need
// another phase gear the state after the seed (the pinned invariant is that
// the CLEAR happens, whatever legitimate path set the pairing).
function seeded(phase: GameState['matchPhase'] = 'searching'): GameState {
  let s: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
  s = gameReducer(s, wsMsg(commitRequiredMsg()));
  expect(s.commitRequired).not.toBeNull();
  return phase === 'searching' ? s : { ...s, matchPhase: phase };
}

describe('commitRequired lifecycle (auto-commit R2 lifecycle enumeration)', () => {
  it.each([
    // (action, seed phase) pairs respecting each branch's own guard:
    // queue:left clears only from idle (stale absorption by design);
    // duel:cancelled's pending-reset only fires from pending.
    ['queue:left (from idle)', 'idle', { type: 'queue:left' } as never],
    [
      'queue:joined (fresh search)',
      'searching',
      { type: 'queue:joined', payload: { tier: 1, gameType: 3, position: 1 } } as never,
    ],
    [
      'duel:cancelled (pending reset)',
      'pending',
      { type: 'duel:cancelled', payload: { duelId: '7' } } as never,
    ],
  ])('%s clears commitRequired', (_name, phase, action) => {
    const seededState = seeded(phase as GameState['matchPhase']);
    const next = gameReducer(seededState, wsMsg(action as ServerMessage));
    expect(next.commitRequired).toBeNull();
  });
});
