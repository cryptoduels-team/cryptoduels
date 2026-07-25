/**
 * Game state types and initial state for the WS game reducer.
 *
 * Extracted from `game-reducer.ts` (AGENTS.md 400-line compliance).
 * Consumed by `game-reducer.ts` and all external importers that only need
 * types/constants (not the reducer function itself).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/src/types/message';

/** Derived from the shared ServerMessage union — eliminates manual type duplication. */
export type ForceCancelledDuel = Extract<
  ServerMessage,
  { type: 'duel:force_cancelled' }
>['payload'];

/** Buffered pong:game_start payload — survives route transition lobby → /duel. */
export type PendingPongGameStart = Extract<ServerMessage, { type: 'pong:game_start' }>['payload'];

/** Pong opponent disconnect grace window — derived from the wire payload. The
 * countdown start instant is captured client-side in the view
 * (PongDisconnectBanner), so this reducer state carries no clock read (ADR-3). */
export type PongOpponentDisconnect = Extract<
  ServerMessage,
  { type: 'pong:opponent_disconnected' }
>['payload'];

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

/** Derived from the canonical `duel:resolved` payload — keeps `gameType` narrowed
 * to the `GameType` union (the hand-redefined shape widened it to `number`,
 * letting illegal values like 999 be representable in `duelResult`). */
export type DuelResolvedPayload = Extract<ServerMessage, { type: 'duel:resolved' }>['payload'];

/** Buffered `chess:game_start` for the lobby → /duel route race (message may
 * arrive before SkillDuelContent mounts). Derived to track the wire shape. */
export type PendingGameStart = Extract<ServerMessage, { type: 'chess:game_start' }>['payload'];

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
  /**
   * The duelId of the most recently resolved duel. Set when `duel:resolved`
   * processes; preserved through `RESET_MATCH` (play-again); cleared by
   * `RESET` (full disconnect reset, returns `INITIAL_GAME_STATE`).
   *
   * Used to discriminate fresh vs stale `match:found` during the play-again
   * idle window: a fresh duelId (different from `lastDuelId`) arriving while
   * `matchPhase === 'idle'` is a live re-match, not a stale replay.
   * When `lastDuelId` is `null` (player never resolved a duel this session,
   * e.g. disconnected during searching), the idle guard drops all
   * `match:found` — preserving the R.22 disconnect-stale contract.
   */
  readonly lastDuelId: string | null;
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
  lastDuelId: null,
});

/** Human-readable descriptions for server error codes. */
export const ERROR_DESCRIPTIONS: Readonly<Partial<Record<ErrorCode, string>>> = Object.freeze({
  QUEUE_FULL: 'La cola está llena. Intenta de nuevo en unos segundos.',
  ALREADY_IN_QUEUE: 'Ya estás en la cola de emparejamiento.',
  ALREADY_IN_DUEL: 'Ya tienes un duelo activo.',
  INVALID_TIER: 'Tier no válido. Vuelve al lobby y selecciona otro.',
  INSUFFICIENT_BALANCE: 'Saldo insuficiente para esta tarifa de entrada.',
  RATE_LIMITED: 'Demasiadas peticiones. Espera un momento.',
  COOLDOWN_ACTIVE: 'Tienes un enfriamiento activo. Espera un momento antes de volver a unirte.',
  INTERNAL_ERROR: 'Error del servidor. Intenta de nuevo.',
});

export type Action =
  | { type: 'WS_MESSAGE'; payload: ServerMessage }
  | { type: 'RESET' }
  | { type: 'RESET_MATCH' }
  | { type: 'CLEAR_PENDING_GAME_START' }
  | { type: 'CLEAR_FORCE_CANCELLED' }
  | { type: 'CLEAR_PENDING_PONG_GAME_START' };
