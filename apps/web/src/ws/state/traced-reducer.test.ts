/**
 * Tests for tracedGameReducer — the matchmaking-transition logging decorator.
 *
 * Verifies it (1) delegates to gameReducer unchanged, (2) logs lifecycle
 * transitions with from/to/ignored, (3) flags guard-discards as ignored,
 * (4) does NOT log non-lifecycle messages or non-WS actions.
 */

import { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wsLog } from '@/ws/lib/ws-log';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-reducer';
import { tracedGameReducer } from '@/ws/state/traced-reducer';

vi.mock('@/ws/lib/ws-log', () => ({ wsLog: vi.fn() }));

const wsLogMock = vi.mocked(wsLog);

function wsMsg(payload: ServerMessage) {
  return { type: 'WS_MESSAGE', payload } as const;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('tracedGameReducer', () => {
  it('returns the same result as gameReducer (delegation)', () => {
    const searching: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
    const next = tracedGameReducer(
      searching,
      wsMsg({ type: 'match:pending', payload: { gameType: GameType.COIN_FLIP, tier: 1 } }),
    );
    expect(next.matchPhase).toBe('pending');
  });

  it('logs match:transition with from/to and ignored=false on a real transition', () => {
    const searching: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
    tracedGameReducer(
      searching,
      wsMsg({ type: 'match:pending', payload: { gameType: GameType.COIN_FLIP, tier: 1 } }),
    );
    expect(wsLogMock).toHaveBeenCalledWith('match:transition', {
      msg: 'match:pending',
      from: 'searching',
      to: 'pending',
      ignored: false,
    });
  });

  it('flags ignored=true when a phase guard discards the message', () => {
    // match:pending is only valid from searching/offered — from 'matched' it is dropped.
    const matched: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '7' };
    tracedGameReducer(
      matched,
      wsMsg({ type: 'match:pending', payload: { gameType: GameType.COIN_FLIP, tier: 1 } }),
    );
    expect(wsLogMock).toHaveBeenCalledWith('match:transition', {
      msg: 'match:pending',
      from: 'matched',
      to: 'matched',
      ignored: true,
    });
  });

  it('includes the error code for error messages', () => {
    tracedGameReducer(
      { ...INITIAL_GAME_STATE, matchPhase: 'searching' },
      wsMsg({ type: 'error', payload: { code: 'QUEUE_FULL' } } as ServerMessage),
    );
    expect(wsLogMock).toHaveBeenCalledWith(
      'match:transition',
      expect.objectContaining({ msg: 'error', code: 'QUEUE_FULL' }),
    );
  });

  it('does NOT log non-lifecycle messages', () => {
    tracedGameReducer(
      { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '7' },
      wsMsg({
        type: 'chess:game_start',
        correlationId: 'test-corr-id',
        payload: {
          duelId: '7',
          color: 'white',
          opponentAddress: '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
          timeMs: 60000,
        },
      } as ServerMessage),
    );
    expect(wsLogMock).not.toHaveBeenCalled();
  });

  it('does NOT log non-WS actions (RESET_MATCH)', () => {
    tracedGameReducer({ ...INITIAL_GAME_STATE, matchPhase: 'searching' }, { type: 'RESET_MATCH' });
    expect(wsLogMock).not.toHaveBeenCalled();
  });
});
