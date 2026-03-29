'use client';

import { createContext, useCallback, useContext, useReducer } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket, type WsConnectionState } from '@/ws/hooks/useWebSocket';
import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/src/types/message';
import { queryKeys } from '@/lib/query-keys';

interface WsContextValue {
  /** Current connection state */
  state: WsConnectionState;
  /** Send a typed message to the server. Queues if disconnected. */
  send: (msg: ClientMessage) => void;
  /** Disconnect manually */
  disconnect: () => void;
  /** Queue position when waiting for a match, null if not in queue */
  queuePosition: number | null;
  /** Active duel ID, null if not in a duel */
  activeDuelId: string | null;
  /** Opponent address for the active duel */
  opponent: `0x${string}` | null;
}

const WsContext = createContext<WsContextValue | null>(null);

const wsUrl = process.env.NEXT_PUBLIC_WS_URL ?? '';

interface WebSocketProviderProps {
  children: React.ReactNode;
}

/**
 * WebSocketProvider — singleton WS connection for the app.
 *
 * Manages game state (queue, active duel) via a reducer that processes
 * server messages. Also syncs TanStack Query cache on fund-related events
 * (duel resolved, balance updates).
 *
 * Must be placed inside Web3Provider (for Wagmi hooks) and QueryProvider
 * (for cache invalidation).
 */
export function WebSocketProvider({ children }: WebSocketProviderProps) {
  const queryClient = useQueryClient();
  const [gameState, dispatch] = useReducer(gameReducer, INITIAL_GAME_STATE);

  const handleMessage = useCallback(
    (msg: ServerMessage) => {
      dispatch({ type: 'WS_MESSAGE', payload: msg });

      // Sync TanStack Query cache on critical events
      if (msg.type === 'duel:resolved') {
        queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
        queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
      }

      if (msg.type === 'match:found') {
        queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
      }
    },
    [queryClient],
  );

  const { state, send, disconnect } = useWebSocket({
    url: wsUrl,
    onMessage: handleMessage,
  });

  return (
    <WsContext.Provider
      value={{
        state,
        send,
        disconnect,
        ...gameState,
      }}
    >
      {children}
    </WsContext.Provider>
  );
}

/**
 * Access WebSocket context. Must be used inside WebSocketProvider.
 */
export function useWsContext(): WsContextValue {
  const ctx = useContext(WsContext);
  if (!ctx) {
    throw new Error('useWsContext must be used inside WebSocketProvider');
  }
  return ctx;
}

// --- Game state reducer ---

interface GameState {
  queuePosition: number | null;
  activeDuelId: string | null;
  opponent: `0x${string}` | null;
}

const INITIAL_GAME_STATE: GameState = {
  queuePosition: null,
  activeDuelId: null,
  opponent: null,
};

type Action = { type: 'WS_MESSAGE'; payload: ServerMessage };

function gameReducer(state: GameState, action: Action): GameState {
  if (action.type !== 'WS_MESSAGE') return state;

  const msg = action.payload;
  switch (msg.type) {
    case 'queue:joined':
      return { ...state, queuePosition: msg.payload.position };
    case 'queue:left':
      return { ...state, queuePosition: null };
    case 'match:found':
      return {
        ...state,
        activeDuelId: msg.payload.duelId,
        opponent: msg.payload.opponent,
        queuePosition: null,
      };
    case 'duel:resolved':
      return { ...state, activeDuelId: null, opponent: null };
    case 'duel:cancelled':
      return { ...state, activeDuelId: null, opponent: null };
    default:
      return state;
  }
}
