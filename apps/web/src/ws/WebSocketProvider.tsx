'use client';

import type {
  ClientMessage,
  ErrorCode,
  ServerMessage,
} from '@cryptoduels/shared/src/types/message';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { queryKeys } from '@/lib/query-keys';
import { toast } from '@/shared/lib/toast';
import { useWebSocket, type WsConnectionState } from '@/ws/hooks/useWebSocket';

/** Subscriber callback for raw server messages. */
export type WsMessageListener = (msg: ServerMessage) => void;

/** Derived from the shared ServerMessage union — eliminates manual type duplication. */
export type ForceCancelledDuel = Extract<
  ServerMessage,
  { type: 'duel:force_cancelled' }
>['payload'];

interface WsContextValue {
  /** Current connection state */
  state: WsConnectionState;
  /** Send a typed message to the server. Queues if disconnected. */
  send: (msg: ClientMessage) => void;
  /** Disconnect manually */
  disconnect: () => void;
  /**
   * Subscribe to raw server messages. Returns an unsubscribe function.
   * Used by game components that need to handle domain-specific messages
   * (e.g., chess:move_made, chess:game_over) without polluting the global reducer.
   */
  subscribe: (listener: WsMessageListener) => () => void;
  /** Queue position when waiting for a match, null if not in queue */
  queuePosition: number | null;
  /** Active duel ID, null if not in a duel */
  activeDuelId: string | null;
  /** Opponent address for the active duel */
  opponent: `0x${string}` | null;
  /** Whether the bot address is the opponent */
  isOpponentBot: boolean;
  /** Assigned game type after match, null if not matched */
  matchedGameType: number | null;
  /** Tier ID for the active duel */
  matchedTierId: number | null;
  /** Match phase: 'idle' | 'searching' | 'pending' | 'matched' | 'resolving' | 'resolved' */
  matchPhase: MatchPhase;
  /** Duel result data from duel:resolved */
  duelResult: DuelResolvedPayload | null;
  /** Last error code from server, null when cleared */
  lastError: ErrorCode | null;
  /** Buffered chess:game_start payload — survives navigation from matchmaking to /duel */
  pendingGameStart: PendingGameStart | null;
  /** Duel Reaper force-cancelled a stuck duel — show banner to player */
  forceCancelledDuel: ForceCancelledDuel | null;
  /** Clear the force-cancelled banner (user dismissed or auto-timeout) */
  clearForceCancelled: () => void;
  /** Dispatch actions to the game reducer (e.g., clear_pending_game_start) */
  dispatch: (action: Action) => void;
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

  // Ref-based subscriber set — avoids re-renders when listeners change
  const listenersRef = useRef(new Set<WsMessageListener>());

  // Queue for ack messages that need to be sent after `send` is available
  const ackQueueRef = useRef<string[]>([]);

  const subscribe = useCallback((listener: WsMessageListener): (() => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const clearForceCancelled = useCallback(() => {
    dispatch({ type: 'CLEAR_FORCE_CANCELLED' });
  }, []);

  const handleMessage = useCallback(
    (msg: ServerMessage) => {
      dispatch({ type: 'WS_MESSAGE', payload: msg });

      // Notify all subscribers (game components, etc.)
      for (const listener of listenersRef.current) {
        try {
          listener(msg);
        } catch (err) {
          console.error('[WS] Subscriber error:', err);
        }
      }

      // Show toast for server errors so the user knows what went wrong.
      // CHESS_GAME_NOT_FOUND is expected during timeout (server already ended
      // the game before the client's last move arrived) — not a user error.
      if (msg.type === 'error' && msg.payload.code !== 'CHESS_GAME_NOT_FOUND') {
        const description = ERROR_DESCRIPTIONS[msg.payload.code] ?? msg.payload.code;
        toast.error('Error', description);
      }

      // Sync TanStack Query cache on critical events
      if (msg.type === 'duel:resolved') {
        // Invalidate Wagmi's readContract query for vault balances.
        // queryKeys.wallet.all does NOT match Wagmi's internal key shape
        // (['readContract', { functionName, address, args, ... }]), so we
        // use a predicate that targets the vault `balances` function directly.
        queryClient.invalidateQueries({
          predicate: (query) => {
            const key = query.queryKey;
            if (!Array.isArray(key) || key.length < 2) return false;
            const params = key[1] as Record<string, unknown> | undefined;
            if (!params || typeof params !== 'object') return false;
            return params.functionName === 'balances' && params.address === VAULT_ADDRESS;
          },
        });
        queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
      }

      if (msg.type === 'match:found') {
        queryClient.invalidateQueries({ queryKey: queryKeys.duels.all });
      }

      // Fix 4: Send ack for chess:game_start so server stops retrying
      if (msg.type === 'chess:game_start' && msg.correlationId) {
        // send() is not available here yet — defer to next tick via ref
        ackQueueRef.current.push(msg.correlationId);
      }
    },
    [queryClient],
  );

  const { state, send, disconnect } = useWebSocket({
    url: wsUrl,
    onMessage: handleMessage,
  });

  // Drain ack queue — sends ack messages queued during handleMessage
  useEffect(() => {
    if (ackQueueRef.current.length === 0) return;
    const pending = ackQueueRef.current.splice(0);
    for (const correlationId of pending) {
      send({ type: 'ack', correlationId });
    }
  });

  return (
    <WsContext.Provider
      value={{
        state,
        send,
        disconnect,
        subscribe,
        clearForceCancelled,
        dispatch,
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

export type MatchPhase = 'idle' | 'searching' | 'pending' | 'matched' | 'resolving' | 'resolved';

export interface DuelResolvedPayload {
  readonly duelId: string;
  readonly seed: string;
  readonly winner: `0x${string}`;
  readonly gameType: number;
}

export interface PendingGameStart {
  readonly duelId: string;
  readonly color: 'white' | 'black';
  readonly opponentAddress: `0x${string}`;
  readonly timeMs: number;
}

export interface GameState {
  queuePosition: number | null;
  activeDuelId: string | null;
  opponent: `0x${string}` | null;
  isOpponentBot: boolean;
  matchedGameType: number | null;
  matchedTierId: number | null;
  matchPhase: MatchPhase;
  duelResult: DuelResolvedPayload | null;
  lastError: ErrorCode | null;
  /** Buffered chess:game_start for race condition — message may arrive before SkillDuelContent mounts */
  pendingGameStart: PendingGameStart | null;
  /** Duel Reaper force-cancelled a stuck duel — triggers StuckDuelBanner */
  forceCancelledDuel: ForceCancelledDuel | null;
}

export const INITIAL_GAME_STATE: GameState = {
  queuePosition: null,
  activeDuelId: null,
  opponent: null,
  isOpponentBot: false,
  matchedGameType: null,
  matchedTierId: null,
  matchPhase: 'idle',
  duelResult: null,
  lastError: null,
  pendingGameStart: null,
  forceCancelledDuel: null,
};

/** Human-readable descriptions for server error codes */
const ERROR_DESCRIPTIONS: Readonly<Partial<Record<ErrorCode, string>>> = Object.freeze({
  QUEUE_FULL: 'La cola está llena. Intenta de nuevo en unos segundos.',
  ALREADY_IN_QUEUE: 'Ya estás en la cola de emparejamiento.',
  ALREADY_IN_DUEL: 'Ya tienes un duelo activo.',
  INVALID_TIER: 'Tier no válido. Vuelve al lobby y selecciona otro.',
  INSUFFICIENT_BALANCE: 'Saldo insuficiente para esta tarifa de entrada.',
  RATE_LIMITED: 'Demasiadas peticiones. Espera un momento.',
  INTERNAL_ERROR: 'Error del servidor. Intenta de nuevo.',
});

export type Action =
  | { type: 'WS_MESSAGE'; payload: ServerMessage }
  | { type: 'RESET' }
  | { type: 'RESET_MATCH' }
  | { type: 'CLEAR_PENDING_GAME_START' }
  | { type: 'CLEAR_FORCE_CANCELLED' };

/** Bot address from env — used to detect bot opponents on the client side */
const BOT_ADDRESS = (process.env.NEXT_PUBLIC_BOT_ADDRESS ?? '').toLowerCase();

export function gameReducer(state: GameState, action: Action): GameState {
  if (action.type === 'RESET') return INITIAL_GAME_STATE;
  if (action.type === 'RESET_MATCH') {
    return {
      ...state,
      matchPhase: 'idle',
      activeDuelId: null,
      opponent: null,
      isOpponentBot: false,
      queuePosition: null,
      matchedGameType: null,
      matchedTierId: null,
      forceCancelledDuel: null,
      pendingGameStart: null,
    };
  }
  if (action.type === 'CLEAR_PENDING_GAME_START') return { ...state, pendingGameStart: null };
  if (action.type === 'CLEAR_FORCE_CANCELLED') return { ...state, forceCancelledDuel: null };
  if (action.type !== 'WS_MESSAGE') return state;

  const msg = action.payload;
  switch (msg.type) {
    case 'error':
      return {
        ...state,
        lastError: msg.payload.code,
        // Reset to idle if still searching — the queue:join failed
        matchPhase: state.matchPhase === 'searching' ? 'idle' : state.matchPhase,
      };
    case 'queue:joined': {
      // Guard: only accept from idle, searching, or resolved (play-again flow).
      // A stale queue:joined arriving during pending/matched/resolving must NOT
      // overwrite matchedGameType/matchedTierId or reset matchPhase.
      if (
        state.matchPhase !== 'idle' &&
        state.matchPhase !== 'resolved' &&
        state.matchPhase !== 'searching'
      )
        return state;
      return {
        ...state,
        queuePosition: msg.payload.position,
        matchedGameType: msg.payload.gameType ?? null,
        matchedTierId: msg.payload.tier,
        matchPhase: 'searching',
        duelResult: null,
        lastError: null,
      };
    }
    case 'queue:left':
      // Guard: only process queue:left when matchPhase is 'idle'. In the normal
      // cancel flow, RESET_MATCH already set matchPhase='idle' before queue:left
      // arrives. If the player re-joined (matchPhase='searching' or beyond),
      // this is a stale queue:left from the previous search — ignore it.
      if (state.matchPhase !== 'idle') return state;
      return {
        ...state,
        matchPhase: 'idle',
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        queuePosition: null,
        matchedGameType: null,
        matchedTierId: null,
        forceCancelledDuel: null,
        pendingGameStart: null,
      };
    case 'match:pending':
      // guard: only valid from 'searching'
      if (state.matchPhase !== 'searching') return state;
      return {
        ...state,
        matchPhase: 'pending',
        matchedGameType: msg.payload.gameType,
        matchedTierId: msg.payload.tier,
        queuePosition: null,
      };
    case 'match:found': {
      // Ignore stale match if user already cancelled (phase reset to idle)
      if (state.matchPhase === 'idle') return state;
      // Idempotency: ignore duplicate match:found for same duel
      if (state.matchPhase === 'matched' && state.activeDuelId === msg.payload.duelId) return state;
      // Stale match:found arriving after the duel already started resolving
      // or finished resolving (e.g. WS reconnect replays the queue tail):
      // absorb it — phase MUST NOT regress from resolving/resolved → matched.
      // Mirrors the absorbing guards on match:pending and duel:resolving.
      // Caught by INV-MonotonicMatchPhase property test (P4.4).
      if (state.matchPhase === 'resolving' || state.matchPhase === 'resolved') return state;
      const opponentAddr = msg.payload.opponent;
      const isBot = BOT_ADDRESS !== '' && opponentAddr.toLowerCase() === BOT_ADDRESS;
      return {
        ...state,
        activeDuelId: msg.payload.duelId,
        opponent: opponentAddr,
        isOpponentBot: isBot,
        matchedGameType: msg.payload.gameType,
        matchPhase: 'matched',
        queuePosition: null,
        forceCancelledDuel: null,
      };
    }
    case 'duel:resolving':
      // guard: only valid from 'matched'
      if (state.matchPhase !== 'matched') return state;
      return {
        ...state,
        matchPhase: 'resolving',
      };
    case 'duel:resolved':
      // Guard: ignore stale duel:resolved when not in an active duel
      if (state.matchPhase === 'idle') return state;
      // Idempotency: ignore duplicate resolved for same duel
      if (state.matchPhase === 'resolved' && state.activeDuelId === msg.payload.duelId)
        return state;
      return {
        ...state,
        matchPhase: 'resolved',
        duelResult: {
          duelId: msg.payload.duelId,
          seed: msg.payload.seed,
          winner: msg.payload.winner,
          gameType: msg.payload.gameType,
        },
      };
    case 'duel:cancelled':
      return {
        ...state,
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        matchPhase: 'idle',
        duelResult: null,
        pendingGameStart: null,
      };
    case 'duel:force_cancelled': {
      const { duelId, reason } = msg.payload ?? {};
      if (!duelId || (reason !== 'timeout' && reason !== 'emergency')) {
        console.error('[WS] Invalid duel:force_cancelled payload', msg.payload);
        return state;
      }
      return {
        ...state,
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        matchPhase: 'idle',
        duelResult: null,
        pendingGameStart: null,
        forceCancelledDuel: { duelId, reason },
      };
    }
    case 'chess:game_start':
      return {
        ...state,
        pendingGameStart: {
          duelId: msg.payload.duelId,
          color: msg.payload.color,
          opponentAddress: msg.payload.opponentAddress,
          timeMs: msg.payload.timeMs,
        },
      };
    default:
      return state;
  }
}
