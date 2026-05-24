/**
 * `gameReducer` — pure state machine for matchmaking + duel lifecycle.
 *
 * Extracted from `WebSocketProvider.tsx` (P4.4 R1 — file size compliance +
 * gives the property tests a stable lib-style import path).
 *
 * Phases (monotonic except for the explicit reset/play-again paths):
 *   idle → searching → pending → matched → resolving → resolved
 *
 * Reset paths (regression allowed):
 *   - RESET / RESET_MATCH                → any → idle
 *   - duel:cancelled / duel:force_cancelled → any → idle
 *   - error during searching             → searching → idle
 *
 * Play-again path:
 *   - queue:joined from resolved         → resolved → searching
 *
 * @security This reducer is the single source of truth for client-side
 *   match state. A regression that allowed `duel:resolved` from a
 *   pre-`matched` phase would freeze the UI in a fake "you won" state
 *   without an on-chain anchor — fund-display divergence.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/src/types/message';
import { wsLog } from '@/ws/lib/ws-log';

/** Derived from the shared ServerMessage union — eliminates manual type duplication. */
export type ForceCancelledDuel = Extract<
  ServerMessage,
  { type: 'duel:force_cancelled' }
>['payload'];

/** Buffered pong:game_start payload — survives route transition lobby → /duel. */
export type PendingPongGameStart = Extract<ServerMessage, { type: 'pong:game_start' }>['payload'];

/** Pong opponent disconnect — timestamp-based so the reducer stays pure (ADR-3). */
export interface PongOpponentDisconnect {
  readonly duelId: string; readonly graceMs: 5000; readonly startedAtMs: number;
}

/**
 * Match phase state machine. The `'offered'` phase lives between `'searching'`
 * and `'pending'` for the Property #8 (MATCHMAKING-CONSTITUTION) consent flow:
 * the server has dispatched `queue:bot_offered` and is waiting for the client
 * to send `queue:bot_accepted` (→ `'pending'`) or `queue:leave` (→ `'idle'`).
 */
export type MatchPhase =
  | 'idle'
  | 'searching'
  | 'offered'
  | 'pending'
  | 'matched'
  | 'resolving'
  | 'resolved';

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
  readonly queuePosition: number | null;
  readonly activeDuelId: string | null;
  readonly opponent: `0x${string}` | null;
  readonly isOpponentBot: boolean;
  /** Server-confirmed game type, narrowed to the registered union so
   * downstream consumers (URL builders, navigation) need no `as GameType`
   * cast. The server contract guarantees a registered value when set. */
  readonly matchedGameType: GameType | null;
  readonly matchedTierId: number | null;
  readonly matchPhase: MatchPhase;
  readonly duelResult: DuelResolvedPayload | null;
  readonly lastError: ErrorCode | null;
  /** Buffered chess:game_start for race condition — message may arrive before SkillDuelContent mounts */
  readonly pendingGameStart: PendingGameStart | null;
  /** Duel Reaper force-cancelled a stuck duel — triggers StuckDuelBanner */
  readonly forceCancelledDuel: ForceCancelledDuel | null;
  /** Buffered pong:game_start — survives route transition lobby → /duel */
  readonly pendingPongGameStart: PendingPongGameStart | null;
  /** Opponent disconnect grace window state; null when not disconnected */
  readonly pongOpponentDisconnect: PongOpponentDisconnect | null;
  /**
   * Time window (ms) the player has to accept a bot offer before silent
   * decline. Set when `queue:bot_offered` arrives (matchPhase → 'offered');
   * cleared on every transition out of 'offered' (accept → 'pending',
   * decline / silence → 'idle', RESET_MATCH).
   */
  readonly botOfferExpiresInMs: number | null;
}

// `Object.freeze` mirrors the pattern used for `ERROR_DESCRIPTIONS` below —
// callers spreading `INITIAL_GAME_STATE` to build new states still works
// (spread reads the frozen source; the new object is fresh and mutable
// at the runtime level, immutable at the type level via the `readonly`
// fields above).
export const INITIAL_GAME_STATE: GameState = Object.freeze({
  queuePosition: null,
  activeDuelId: null,
  opponent: null,
  isOpponentBot: false,
  matchedGameType: null,
  matchedTierId: null,
  matchPhase: 'idle' as const,
  duelResult: null,
  lastError: null,
  pendingGameStart: null,
  forceCancelledDuel: null,
  botOfferExpiresInMs: null,
  pendingPongGameStart: null,
  pongOpponentDisconnect: null,
});

/** Human-readable descriptions for server error codes. */
export const ERROR_DESCRIPTIONS: Readonly<Partial<Record<ErrorCode, string>>> = Object.freeze({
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
  | { type: 'CLEAR_FORCE_CANCELLED' }
  | { type: 'CLEAR_PENDING_PONG_GAME_START' };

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
      botOfferExpiresInMs: null,
      pendingPongGameStart: null,
      pongOpponentDisconnect: null,
      // Clear lastError: derivePhase() freezes UI on stale errors (RESET_MATCH = explicit start-over).
      lastError: null,
    };
  }
  if (action.type === 'CLEAR_PENDING_GAME_START') return { ...state, pendingGameStart: null };
  if (action.type === 'CLEAR_FORCE_CANCELLED') return { ...state, forceCancelledDuel: null };
  if (action.type === 'CLEAR_PENDING_PONG_GAME_START') return { ...state, pendingPongGameStart: null };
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
      // Guard: process queue:left only when the local state ALREADY expects
      // to leave — 'idle' (post RESET_MATCH cancel flow) or 'offered'
      // (Property #8: server emitted queue:left after bot offer decline /
      // silence timeout). If the player re-joined (matchPhase='searching'
      // or beyond), this is a stale queue:left from the previous search.
      if (state.matchPhase !== 'idle' && state.matchPhase !== 'offered') return state;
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
        botOfferExpiresInMs: null,
      };
    case 'queue:bot_offered':
      // Property #8: only valid from 'searching'. Server only dispatches the
      // offer when the player is queued. Any other phase = stale.
      if (state.matchPhase !== 'searching') return state;
      return {
        ...state,
        matchPhase: 'offered',
        botOfferExpiresInMs: msg.payload.timeoutMs,
        matchedTierId: msg.payload.tier,
        matchedGameType: msg.payload.gameType,
      };
    case 'match:pending':
      // guard: valid from 'searching' (human match arriving) or 'offered'
      // (bot accept path — server confirms the pairing after queue:bot_accepted).
      if (state.matchPhase !== 'searching' && state.matchPhase !== 'offered') return state;
      return {
        ...state,
        matchPhase: 'pending',
        matchedGameType: msg.payload.gameType,
        matchedTierId: msg.payload.tier,
        queuePosition: null,
        botOfferExpiresInMs: null,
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
      // Caught by INV-MonotonicMatchPhase property test (P4.4 baseline).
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
      // Phase guard: only accept duel:resolved from `matched` or `resolving`.
      // A pre-`matched` phase has no `activeDuelId` yet — accepting `resolved`
      // there would set `duelResult` with a duelId the client never tracked,
      // producing a fake "you won" UI without an on-chain anchor (fund-display
      // divergence). Caught by Sonnet adversarial review (P4.4 R1, Finding 1).
      // The `resolved + sameDuelId` idempotency case (server retry) is also a
      // no-op and falls through this same return.
      if (state.matchPhase !== 'matched' && state.matchPhase !== 'resolving') return state;
      // duelId guard: reconnect-replay can deliver a stale `duel:resolved` for a
      // PREVIOUS duel while the client is now `matched` for a NEW duel. Without
      // this guard, the previous duel's `winner` would overwrite `duelResult`
      // for a duelId the user is no longer playing — same fund-display
      // divergence pattern as F1, by a different trigger path. Caught by Sonnet
      // adversarial R2 (P4.4 R2, Finding R2-1).
      if (state.activeDuelId !== null && state.activeDuelId !== msg.payload.duelId) return state;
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
      // The createDuelSaga emits duel:cancelled (duelId "0") on a FAILED
      // createDuel and has ALREADY re-queued the player server-side
      // (compensate → addPlayer). Recover to 'searching' so the elapsed timer
      // resumes AND the server's retry (match:pending / queue:bot_offered) is
      // not dropped by their 'searching'-only phase guards.
      //
      // Recovery applies ONLY from a PRE-MATCH phase ('pending'/'offered').
      // Checking activeDuelId alone is insufficient: a player who cancelled
      // (handleCancel → RESET_MATCH → 'idle', activeDuelId null, navigating to
      // /lobby) while the saga's createDuel was in flight would otherwise be
      // resurrected into 'searching' by the delayed duel:cancelled — against
      // their explicit cancel. From 'idle' we absorb. A real duel cancel
      // (activeDuelId set: matched/resolving) resets to 'idle' below.
      if (state.activeDuelId === null) {
        if (state.matchPhase !== 'pending' && state.matchPhase !== 'offered') {
          return state; // absorb — user already cancelled (idle) or not in a match attempt
        }
        return {
          ...state,
          opponent: null,
          isOpponentBot: false,
          matchPhase: 'searching',
          duelResult: null,
          pendingGameStart: null,
          pendingPongGameStart: null,
          pongOpponentDisconnect: null,
        };
      }
      return {
        ...state,
        activeDuelId: null,
        opponent: null,
        isOpponentBot: false,
        matchPhase: 'idle',
        duelResult: null,
        pendingGameStart: null,
        pendingPongGameStart: null,
        pongOpponentDisconnect: null,
      };
    case 'duel:force_cancelled': {
      const { duelId, reason } = msg.payload ?? {};
      if (!duelId || (reason !== 'timeout' && reason !== 'emergency')) {
        // Structured log — discrete fields only, no payload spread
        // (project rule: "Never log WS payloads or auth tokens").
        wsLog('ws:invalid_force_cancelled_payload', {
          duelIdPresent: Boolean(duelId),
          reasonValid: reason === 'timeout' || reason === 'emergency',
        });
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
        pendingPongGameStart: null,
        pongOpponentDisconnect: null,
        forceCancelledDuel: { duelId, reason },
      };
    }
    case 'chess:game_start':
      // Phase + duelId guard (P4.4 R2, Sonnet R2-5): without this, a stale
      // chess:game_start from a previous duel could pre-populate the chess
      // board for the wrong duel during play-again or reconnect-replay.
      // Accept ONLY when the client is in `matched` for the same duelId
      // (the server only emits chess:game_start after match:found).
      if (state.matchPhase !== 'matched' || state.activeDuelId !== msg.payload.duelId)
        return state;
      return {
        ...state,
        pendingGameStart: {
          duelId: msg.payload.duelId,
          color: msg.payload.color,
          opponentAddress: msg.payload.opponentAddress,
          timeMs: msg.payload.timeMs,
        },
      };
    case 'pong:game_start':
      // Dual guard: same pattern as chess:game_start (P4.4 R2, Sonnet R2-5).
      if (state.matchPhase !== 'matched' || state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: msg.payload };
    case 'pong:opponent_disconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pongOpponentDisconnect: { duelId: msg.payload.duelId, graceMs: msg.payload.graceMs, startedAtMs: Date.now() } };
    case 'pong:opponent_reconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pongOpponentDisconnect: null };
    case 'pong:game_over':
      // Only clear pong UI state — matchPhase advances via duel:resolved.
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: null, pongOpponentDisconnect: null };
    default:
      return state;
  }
}
