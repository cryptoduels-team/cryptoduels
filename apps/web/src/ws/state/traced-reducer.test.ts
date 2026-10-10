/**
 * Tests for tracedGameReducer — the matchmaking-transition logging decorator.
 *
 * Verifies it (1) delegates to gameReducer unchanged, (2) logs lifecycle
 * transitions via the right wsLog severity (`info` for normal, `error` for
 * guard-discards), (3) covers the full match lifecycle including
 * `duel:resolving` and `duel:resolved`, (4) does NOT log non-lifecycle
 * messages or non-WS actions.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wsLog } from '@/ws/lib/ws-log';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';
import { tracedGameReducer } from '@/ws/state/traced-reducer';

vi.mock('@/ws/lib/ws-log', () => {
  const callable = vi.fn();
  Object.assign(callable, { info: vi.fn(), error: vi.fn() });
  return { wsLog: callable };
});

// vi.mocked unwraps the call-signature only; access .info/.error via cast.
const wsLogMock = wsLog as unknown as ReturnType<typeof vi.fn> & {
  info: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
};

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

  it('uses wsLog.info (not error) for a normal transition', () => {
    const searching: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'searching' };
    tracedGameReducer(
      searching,
      wsMsg({ type: 'match:pending', payload: { gameType: GameType.COIN_FLIP, tier: 1 } }),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'match:pending',
      from: 'searching',
      to: 'pending',
      ignored: false,
    });
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('uses wsLog.error (not info) when a phase guard discards the message', () => {
    // match:pending is only valid from searching — from 'matched' it is dropped.
    const matched: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '7' };
    tracedGameReducer(
      matched,
      wsMsg({ type: 'match:pending', payload: { gameType: GameType.COIN_FLIP, tier: 1 } }),
    );
    expect(wsLogMock.error).toHaveBeenCalledWith('match:transition', {
      msg: 'match:pending',
      from: 'matched',
      to: 'matched',
      ignored: true,
    });
    expect(wsLogMock.info).not.toHaveBeenCalled();
  });

  it('includes the error code for error messages (and uses .info since it is not a guard-discard)', () => {
    tracedGameReducer(
      { ...INITIAL_GAME_STATE, matchPhase: 'searching' },
      wsMsg({ type: 'error', payload: { code: WsErrorCode.RATE_LIMITED } } as ServerMessage),
    );
    // 'error' from 'searching' resets to 'idle' (not a guard-discard) — info severity.
    expect(wsLogMock.info).toHaveBeenCalledWith(
      'match:transition',
      expect.objectContaining({ msg: 'error', code: WsErrorCode.RATE_LIMITED }),
    );
  });

  it('traces duel:resolving transitions (matched → resolving)', () => {
    const matched: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'matched', activeDuelId: '7' };
    tracedGameReducer(
      matched,
      wsMsg({ type: 'duel:resolving', payload: { duelId: '7' } } as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'duel:resolving',
      from: 'matched',
      to: 'resolving',
      ignored: false,
    });
  });

  it('traces duel:resolved transitions (resolving → resolved)', () => {
    const resolving: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'resolving',
      activeDuelId: '7',
    };
    tracedGameReducer(
      resolving,
      wsMsg({
        type: 'duel:resolved',
        correlationId: 'cid',
        payload: {
          duelId: '7',
          seed: '123',
          winner: '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          gameType: GameType.COIN_FLIP,
          resolutionSource: 'vrf',
        },
      } as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'duel:resolved',
      from: 'resolving',
      to: 'resolved',
      ignored: false,
    });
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
    expect(wsLogMock.info).not.toHaveBeenCalled();
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('does NOT log non-WS actions (RESET_MATCH)', () => {
    tracedGameReducer({ ...INITIAL_GAME_STATE, matchPhase: 'searching' }, { type: 'RESET_MATCH' });
    expect(wsLogMock.info).not.toHaveBeenCalled();
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });
});
