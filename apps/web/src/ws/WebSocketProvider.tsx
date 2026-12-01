'use client';

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ClientMessage, ServerMessage } from '@cryptoduels/shared/types/message';
import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useEffect, useReducer, useRef } from 'react';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { queryKeys } from '@/shared/lib/query-keys';
import { toast } from '@/shared/lib/toast';
import { useWebSocket, type WsConnectionState } from '@/ws/hooks/useWebSocket';
import { wsLog } from '@/ws/lib/ws-log';
import { shouldDeferAck } from '@/ws/state/ack-disposition';
import { gameReducer } from '@/ws/state/game-reducer';
import {
  type Action,
  type DuelResolvedPayload,
  ERROR_DESCRIPTIONS,
  type ForceCancelledDuel,
  type GameState,
  INITIAL_GAME_STATE,
  type MatchPhase,
  type PendingGameStart,
  type PendingPongGameStart,
  type PongOpponentDisconnect,
} from '@/ws/state/game-state';
import { tracedGameReducer } from '@/ws/state/traced-reducer';

/** Subscriber callback for raw server messages. */
export type WsMessageListener = (msg: ServerMessage) => void;

// Re-exports below kept narrow to the types ACTUALLY consumed externally
// (verified via grep on `apps/web/src`). Internal types (`Action`,
// `gameReducer`, `INITIAL_GAME_STATE`, `ERROR_DESCRIPTIONS`, `GameState`,
// `ForceCancelledDuel`, `PendingGameStart`) live in `@/ws/state/game-state`
// — tests and internal modules import them from there directly.
export type { CommitRequired, DuelResolvedPayload, MatchPhase } from '@/ws/state/game-state';

export interface WsContextValue {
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
  /** Assigned game type after match, null if not matched. Narrowed to GameType
   * so consumers can use the value directly in URL builders, indexers, and
   * navigation without `as GameType` casts at every call site. */
  matchedGameType: GameType | null;
  /** Tier ID for the active duel */
  matchedTierId: number | null;
  /** Match phase: 'idle' | 'searching' | 'offered' | 'pending' | 'matched' | 'resolving' | 'resolved' */
  matchPhase: MatchPhase;
  /** Duel result data from duel:resolved */
  duelResult: DuelResolvedPayload | null;
  /** Last error code from server, null when cleared */
  lastError: WsErrorNumber | null;
  /** Buffered chess:game_start payload — survives navigation from matchmaking to /duel */
  pendingGameStart: PendingGameStart | null;
  /** Duel Reaper force-cancelled a stuck duel — show banner to player */
  forceCancelledDuel: ForceCancelledDuel | null;
  /** Buffered pong:game_start — survives route transition lobby → /duel */
  pendingPongGameStart: PendingPongGameStart | null;
  /** Opponent disconnect grace window; null when not disconnected */
  pongOpponentDisconnect: PongOpponentDisconnect | null;
  /** Commit required: paired by matchmaking, client must call createDuelFromQueue */
  commitRequired: CommitRequired | null;
  /** Live `queue:bot_offered` proposal (constitution #8) — null when none. */
  botOffer: BotOffer | null;
  /** Clear the force-cancelled banner (user dismissed or auto-timeout) */
  clearForceCancelled: () => void;
  /** Dispatch actions to the game reducer (e.g., clear_pending_game_start) */
  dispatch: (action: Action) => void;
}

export const WsContext = createContext<WsContextValue | null>(null);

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
  const [gameState, dispatch] = useReducer(tracedGameReducer, INITIAL_GAME_STATE);

  // Ref-based subscriber set — avoids re-renders when listeners change
  const listenersRef = useRef(new Set<WsMessageListener>());

  // Latest `send`, mirrored into a ref so handleMessage can ack
  // render-independently WITHOUT closing over `send` (declared after
  // handleMessage — adding it to the dep array would recreate handleMessage on
  // every reconnect and trigger reconnect storms). Wired by the effect that
  // follows useWebSocket; the no-op default is never hit (messages only arrive
  // post-connection, after that effect has run).
  const sendRef = useRef<(msg: ClientMessage) => void>(() => {});

  // Live game state mirrored into a ref so a message's ack disposition
  // (apply/absorb → ack vs defer → retry) is classified against the CURRENT
  // state without waiting for the dispatch to flush. `advanceAndDispatch`
  // advances it synchronously on EVERY dispatch — WS and non-WS alike — so a
  // game_start racing a non-WS RESET_MATCH (play-again) classifies against the
  // post-reset state, not a stale matched/duel-A. The effect is a safety net
  // re-affirming the ref against the committed render.
  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Advance the state-mirror ref and dispatch in lockstep, returning the
  // pre/post states for ack classification. Exposed as the context `dispatch`
  // so non-WS dispatches (RESET_MATCH, CLEAR_*) keep the ref synchronously
  // current — the fix for the gameStateRef-staleness frozen-game race (#2444).
  const advanceAndDispatch = (action: Action): { prev: GameState; next: GameState } => {
    const prev = gameStateRef.current;
    const next = gameReducer(prev, action);
    gameStateRef.current = next;
    dispatch(action);
    return { prev, next };
  };

  const subscribe = (listener: WsMessageListener): (() => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  };

  const clearForceCancelled = () => {
    advanceAndDispatch({ type: 'CLEAR_FORCE_CANCELLED' });
  };

  const handleMessage = (msg: ServerMessage) => {
    const action: Action = { type: 'WS_MESSAGE', payload: msg };
    // Advance the state mirror and dispatch in one step. `prev`/`next` drive
    // the ack disposition; the ref moves exactly once (no double-advance).
    const { prev, next } = advanceAndDispatch(action);

    // Notify all subscribers (game components, etc.)
    for (const listener of listenersRef.current) {
      try {
        listener(msg);
      } catch (err) {
        wsLog('ws:subscriber_error', {
          error: err instanceof Error ? err.message : String(err),
          msgType: msg.type,
        });
      }
    }

    // Show toast for server errors so the user knows what went wrong.
    // CHESS_GAME_NOT_FOUND / PONG_GAME_NOT_FOUND are expected races (server
    // already ended the game before the client's last input arrived) — not a
    // user error. DUEL_NOT_FOUND (4040) is generic and SHOULD toast.
    if (
      msg.type === 'error' &&
      msg.payload.code !== WsErrorCode.CHESS_GAME_NOT_FOUND &&
      msg.payload.code !== WsErrorCode.PONG_GAME_NOT_FOUND
    ) {
      const description =
        ERROR_DESCRIPTIONS[msg.payload.code as keyof typeof ERROR_DESCRIPTIONS] ??
        String(msg.payload.code);
      toast.error('Error', description);
    }

    // Sync TanStack Query cache on critical events
    if (msg.type === 'duel:resolved') {
      // Show info toast when resolution was via fallback (VRF callback delayed).
      // The player may wonder why the result appeared without a VRF coin flip.
      if (msg.payload.resolutionSource === 'fallback') {
        toast.info(
          'Duelo resuelto por el sistema',
          'El callback de VRF tardó más de lo habitual. El sistema ha resuelto el duelo de forma justa con un seed generado automáticamente. Ambos jugadores han sido informados.',
        );
      }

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

    // Invalidate Wagmi's readContract query for vault balances on force-cancel
    // (same as duel:resolved — the refunded player's balance changes).
    if (msg.type === 'duel:force_cancelled') {
      queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey;
          if (!Array.isArray(key) || key.length < 2) return false;
          const params = key[1] as Record<string, unknown> | undefined;
          if (!params || typeof params !== 'object') return false;
          return params.functionName === 'balances' && params.address === VAULT_ADDRESS;
        },
      });
    }

    // Ack every correlationId-bearing message EXCEPT one the reducer deferred
    // (a too-early game_start): withholding its ack lets the worker's
    // DeliveryManager retry until the client is matched and buffers it.
    // Sent synchronously through sendRef — render-independent, so absorbed
    // acks during steady pong play (the provider does not re-render) are not
    // delayed. See ws/state/ack-disposition.ts.
    if ('correlationId' in msg && msg.correlationId && !shouldDeferAck(prev, msg, next)) {
      sendRef.current({ type: 'ack', correlationId: msg.correlationId });
    }
  };

  const { state, send, disconnect } = useWebSocket({
    url: wsUrl,
    onMessage: handleMessage,
  });

  // Keep the ack sender pointed at the latest `send`. handleMessage acks
  // through this ref (not a direct `send` closure) to stay off its dependency
  // array — see the sendRef declaration above.
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  return (
    <WsContext.Provider
      value={{
        state,
        send,
        disconnect,
        subscribe,
        clearForceCancelled,
        dispatch: advanceAndDispatch,
        ...gameState,
      }}
    >
      {children}
    </WsContext.Provider>
  );
}

import type { BotOffer, CommitRequired } from '@/ws/state/game-state';

/**
 * Access WebSocket context. Must be used inside WebSocketProvider.
 */
export function useWsContext(): WsContextValue {
  const ctx = use(WsContext);
  if (!ctx) {
    throw new Error('useWsContext must be used inside WebSocketProvider');
  }
  return ctx;
}

// Reducer body lives in `apps/web/src/ws/state/game-reducer.ts`. The provider
// re-exports its types and the reducer itself for backwards compatibility
// (existing imports from `@/ws/WebSocketProvider` keep working).
