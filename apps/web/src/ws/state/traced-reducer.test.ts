/**
 * Tests for tracedGameReducer — the matchmaking-transition logging decorator.
 *
 * Verifies it (1) delegates to gameReducer unchanged, (2) logs lifecycle
 * transitions via the right wsLog severity (`info` for normal, `error` for
 * guard-discards), (3) covers the full match lifecycle including
 * `duel:resolving` and `duel:resolved`, (4) does NOT log non-lifecycle
 * messages or non-WS actions, and (5) applies the new BENIGN_IGNORES
 * classification (Fix 1 — matchmaking feedback hardening).
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wsLog } from '@/ws/lib/ws-log';
import { gameReducer } from '@/ws/state/game-reducer';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';
import { BENIGN_IGNORES, tracedGameReducer } from '@/ws/state/traced-reducer';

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

function wsMsg(msg: ServerMessage) {
  return { type: 'WS_MESSAGE', payload: msg } as const;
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
    // This is a non-benign ignore (not listed in BENIGN_IGNORES).
    const matched: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'matched',
      activeDuelId: '7',
    };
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

  // ── Benign ignores (Fix 1 — matchmaking feedback hardening) ────────────

  it('BENIGN.1 — duel:resolving|pending: logs info (not error)', () => {
    // delivery race: duel:resolving arrives while client is still in pending
    const pending: GameState = { ...INITIAL_GAME_STATE, matchPhase: 'pending' };
    tracedGameReducer(
      pending,
      wsMsg({ type: 'duel:resolving', payload: { duelId: '7' } } as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'duel:resolving',
      from: 'pending',
      to: 'pending',
      ignored: true,
    });
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('BENIGN.2 — match:found|matched: at-least-once redelivery → info', () => {
    const matched: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'matched',
      activeDuelId: '7',
    };
    tracedGameReducer(
      matched,
      wsMsg({
        type: 'match:found',
        correlationId: 'dup',
        payload: {
          duelId: '7',
          opponent: '0x1111111111111111111111111111111111111111',
          gameType: 0,
          entryAmount: '5000000',
        },
      } as unknown as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'match:found',
      from: 'matched',
      to: 'matched',
      ignored: true,
    });
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('BENIGN.3 — match:found|resolving: reconnect replay → info', () => {
    const resolving: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'resolving',
      activeDuelId: '7',
    };
    tracedGameReducer(
      resolving,
      wsMsg({
        type: 'match:found',
        correlationId: 'replay',
        payload: {
          duelId: '5',
          opponent: '0x2222222222222222222222222222222222222222',
          gameType: 1,
          entryAmount: '5000000',
        },
      } as unknown as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'match:found',
      from: 'resolving',
      to: 'resolving',
      ignored: true,
    });
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('BENIGN.4 — match:found|resolved: reconnect replay → info', () => {
    const resolved: GameState = {
      ...INITIAL_GAME_STATE,
      matchPhase: 'resolved',
      activeDuelId: '7',
    };
    tracedGameReducer(
      resolved,
      wsMsg({
        type: 'match:found',
        correlationId: 'replay',
        payload: {
          duelId: '3',
          opponent: '0x3333333333333333333333333333333333333333',
          gameType: 2,
          entryAmount: '5000000',
        },
      } as unknown as ServerMessage),
    );
    expect(wsLogMock.info).toHaveBeenCalledWith('match:transition', {
      msg: 'match:found',
      from: 'resolved',
      to: 'resolved',
      ignored: true,
    });
    expect(wsLogMock.error).not.toHaveBeenCalled();
  });

  it('BENIGN.5 — every member of BENIGN_IGNORES is genuinely ignored by gameReducer', () => {
    // Build the state per entry and assert that gameReducer actually returns
    // the same reference (dead-entry detection).
    for (const key of BENIGN_IGNORES) {
      const [type, fromPhase] = key.split('|') as [string, typeof INITIAL_GAME_STATE.matchPhase];
      const state: GameState = {
        ...INITIAL_GAME_STATE,
        matchPhase: fromPhase,
        activeDuelId:
          fromPhase === 'matched' || fromPhase === 'resolving' || fromPhase === 'resolved'
            ? 'active'
            : null,
      };
      const msg: ServerMessage = {
        type: type as ServerMessage['type'],
        correlationId: 'bench',
        payload:
          type === 'match:found'
            ? {
                duelId: 'active',
                opponent: '0x1111111111111111111111111111111111111111',
                gameType: 0,
                entryAmount: '5000000',
              }
            : {},
      } as unknown as ServerMessage;
      const next = gameReducer(state, wsMsg(msg));
      expect(next).toBe(state);
    }
  });
});
