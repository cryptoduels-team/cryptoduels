'use client';

import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/types/message';
import { useReducer, useRef } from 'react';
import { gameReducer } from '@/ws/state/game-reducer';
import { INITIAL_GAME_STATE } from '@/ws/state/game-state';
import { WsContext, type WsContextValue, type WsMessageListener } from '@/ws/WebSocketProvider';

/**
 * Mock-mode WebSocket loopback.
 *
 * WsShell skips the real WebSocketProvider when IS_MOCK_MODE is on (no WS URL,
 * no server in E2E), but duel pages call useWsContext at render time — without
 * a provider value the hook throws during SSR and the whole route 500s. Beyond
 * not throwing, this provider acts as a LOOPBACK SERVER: UI sends are answered
 * with the server messages the real worker would emit (queue → match → game
 * start → resolution), so E2E specs drive the real UI with no test hooks.
 *
 * The reducer is the production gameReducer — the context value spreads its
 * state exactly like the real provider does, so every consumer sees a
 * type-correct, behaviorally faithful context.
 */
const MOCK_OPPONENT = '0x1234567890abcdef1234567890abcdef12345678' as `0x${string}`;
const MOCK_DUEL_ID = 'mock-duel-0001';
const MOCK_SEED = 'mock-vrf-seed-0001';

function emit(handleMessage: (msg: ServerMessage) => void, delayMs: number, msg: ServerMessage) {
  setTimeout(() => handleMessage(msg), delayMs);
}

export function MockWebSocketProvider({ children }: { children: React.ReactNode }) {
  const [gameState, dispatch] = useReducer(gameReducer, INITIAL_GAME_STATE);
  const listenersRef = useRef<Set<WsMessageListener>>(new Set());

  function handleMessage(msg: ServerMessage) {
    dispatch({ type: 'WS_MESSAGE', payload: msg });
    for (const listener of listenersRef.current) {
      try {
        listener(msg);
      } catch {
        // A throwing subscriber must not break the loopback (same policy as the
        // real provider's subscriber dispatch).
      }
    }
  }

  function subscribe(listener: WsMessageListener) {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }

  // Context value: the React Compiler memoizes this object, so its identity only
  // changes when `gameState` does (stable closures: send, subscribe, dispatch).
  // No manual useMemo — repo standard with the compiler enabled.
  const value: WsContextValue = {
    state: 'connected',
    send,
    disconnect: () => {},
    subscribe,
    clearForceCancelled: () => dispatch({ type: 'CLEAR_FORCE_CANCELLED' }),
    dispatch,
    ...gameState,
  };

  function send(msg: ClientMessage) {
    switch (msg.type) {
      case 'queue:join': {
        const { tier, gameType } = msg.payload;
        emit(handleMessage, 300, {
          type: 'queue:joined',
          correlationId: 'mock-qj',
          payload: { tier, position: 1 },
        });
        emit(handleMessage, 1100, {
          type: 'match:found',
          correlationId: 'mock-mf',
          payload: {
            duelId: MOCK_DUEL_ID,
            opponent: MOCK_OPPONENT,
            gameType: gameType ?? 3,
            entryAmount: '1.00',
          },
        });
        if (gameType === 4) {
          emit(handleMessage, 1700, {
            type: 'pong:game_start',
            correlationId: 'mock-pg',
            payload: {
              duelId: MOCK_DUEL_ID,
              side: 'left',
              opponentAddress: MOCK_OPPONENT,
              seed: 42,
              fieldDimensions: { width: 800, height: 500 },
              paddleConfig: { width: 12, height: 90, margin: 16, maxSpeed: 520 },
              ballConfig: { size: 12, initialSpeed: 320, maxSpeed: 640, speedIncrement: 24 },
              pointsToWin: 5,
              gameDurationMs: 60_000,
              snapshotRateHz: 30,
              serverTimeMs: Date.now(),
            },
          });
        } else if (gameType === 3) {
          emit(handleMessage, 1700, {
            type: 'chess:game_start',
            correlationId: 'mock-cg',
            payload: {
              duelId: MOCK_DUEL_ID,
              color: 'white',
              opponentAddress: MOCK_OPPONENT,
              timeMs: 300_000,
            },
          });
        }
        break;
      }
      case 'chess:resign':
      case 'pong:resign':
        emit(handleMessage, 400, {
          type: 'duel:resolved',
          correlationId: 'mock-fr',
          payload: {
            duelId: MOCK_DUEL_ID,
            seed: MOCK_SEED,
            winner: MOCK_OPPONENT,
            gameType: msg.type === 'chess:resign' ? 3 : 4,
            resolutionSource: 'vrf',
          },
        });
        break;
      case 'duel:choose':
        emit(handleMessage, 300, { type: 'duel:resolving', payload: { duelId: MOCK_DUEL_ID } });
        emit(handleMessage, 1200, {
          type: 'duel:resolved',
          correlationId: 'mock-vr',
          payload: {
            duelId: MOCK_DUEL_ID,
            seed: MOCK_SEED,
            winner: MOCK_OPPONENT,
            gameType: 0,
            resolutionSource: 'vrf',
          },
        });
        break;
      case 'queue:leave':
        emit(handleMessage, 200, { type: 'queue:left', payload: { tier: 1 } });
        break;
      default:
        // auth, ack, ping, moves: nothing to simulate for the E2E flows.
        break;
    }
  }

  return <WsContext.Provider value={value}>{children}</WsContext.Provider>;
}
