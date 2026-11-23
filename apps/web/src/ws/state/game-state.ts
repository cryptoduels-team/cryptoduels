/**
 * Game state types and initial state for the WS game reducer.
 *
 * Extracted from `game-reducer.ts` (AGENTS.md 400-line compliance).
 * Consumed by `game-reducer.ts` and all external importers that only need
 * types/constants (not the reducer function itself).
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { WsErrorNumber } from '@cryptoduels/shared/types/message-server';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';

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
 * Match phase state machine.
 */
export type MatchPhase = 'idle' | 'searching' | 'pending' | 'matched' | 'resolving' | 'resolved';

/** Derived from the canonical `duel:resolved` wire payload.
 * Note: `resolutionSource` is always present on the wire — see
 * `packages/shared/src/types/message-server.ts`. */
export type DuelResolvedPayload = Extract<ServerMessage, { type: 'duel:resolved' }>['payload'] & {
  readonly resolutionSource?: 'vrf' | 'fallback';
};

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
  readonly lastError: WsErrorNumber | null;
  /** Buffered chess:game_start for race condition — message may arrive before SkillDuelContent mounts */
  readonly pendingGameStart: PendingGameStart | null;
  /** Duel Reaper force-cancelled a stuck duel — triggers StuckDuelBanner */
  readonly forceCancelledDuel: ForceCancelledDuel | null;
  /** Buffered pong:game_start — survives route transition lobby → /duel */
  readonly pendingPongGameStart: PendingPongGameStart | null;
  /** Opponent disconnect grace window state; null when not disconnected */
  readonly pongOpponentDisconnect: PongOpponentDisconnect | null;
  /**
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
  /**
   * Matchmaking paired the player — either side must sign createDuelFromQueue.
   *
   * The WS sends `match:commit_required` with the opponent address, game type,
   * tier and the absolute deadline (server clock). The client stores it so the
   * lobby queue section can render a "Create duel" CTA. Cleared by
   * `match:found` (the duel is now registered on-chain) and by
   * `RESET_MATCH` / `RESET`.
   */
  readonly commitRequired: CommitRequired | null;
  /**
   * Constitution #8 (bot consent): a live `queue:bot_offered` proposal. The
   * UI renders accept/decline; a fresh queue:joined, RESET and RESET_MATCH
   * clear it (a stale offer must never survive a new pairing). The deadline
   * is client-derived at receipt (CM.9-11 semantics) from the relative
   * `expiresInMs` so a skewed clock never shows a dead window.
   */
  readonly botOffer: BotOffer | null;
}

/**
 * Payload of the `queue:bot_offered` WS message, with the client-derived
 * deadline (unix seconds) for the countdown.
 */
export interface BotOffer {
  readonly tier: number;
  readonly gameType: GameType | undefined;
  /** Unix seconds when the offer window expires (client clock). */
  readonly expiresAt: number;
}

/**
 * Payload of the `match:commit_required` WS message.
 *
 * Carries everything the client needs to offer a "Create duel" button: the
 * opponent to pass to createDuelFromQueue, the game/tier, and the absolute
 * deadline so the UI can count down.
 */
export interface CommitRequired {
  readonly opponent: `0x${string}`;
  readonly gameType: GameType;
  readonly tier: number;
  /** Unix seconds when this pairing window expires. */
  readonly expiresAt: number;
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
  pendingPongGameStart: null,
  pongOpponentDisconnect: null,
  lastDuelId: null,
  commitRequired: null,
  botOffer: null,
});

/** Human-readable descriptions for server error codes. */
export const ERROR_DESCRIPTIONS: Readonly<Partial<Record<WsErrorNumber, string>>> = Object.freeze({
  [WsErrorCode.ALREADY_IN_QUEUE]: 'Ya estás en la cola de emparejamiento.',
  [WsErrorCode.ALREADY_IN_DUEL]: 'Ya tienes un duelo activo.',
  [WsErrorCode.INVALID_MESSAGE]: 'Mensaje inválido.',
  [WsErrorCode.RATE_LIMITED]: 'Demasiadas peticiones. Espera un momento.',
  [WsErrorCode.QUEUE_FULL]: 'La cola está llena. Intenta de nuevo en unos segundos.',
  [WsErrorCode.INSUFFICIENT_BALANCE]: 'Saldo insuficiente para entrar a este duelo.',
  [WsErrorCode.COOLDOWN_ACTIVE]: 'Espera un momento antes de volver a entrar en la cola.',
  [WsErrorCode.PAIRING_IN_PROGRESS]:
    'Tu emparejamiento sigue en curso mientras firmas el duelo. Termínalo o espera unos segundos.',
  [WsErrorCode.CHOICE_INVALID]: 'Elección inválida.',
  [WsErrorCode.CHOICE_TIMEOUT]: 'Tiempo de elección agotado.',
  [WsErrorCode.AUTH_EXPIRED]: 'Sesión expirada.',
  [WsErrorCode.AUTH_FAILED]: 'Autenticación fallida.',
  [WsErrorCode.INTERNAL_ERROR]: 'Error del servidor. Intenta de nuevo.',
  [WsErrorCode.DUEL_NOT_FOUND]: 'Duelo no encontrado.',
  [WsErrorCode.CHESS_GAME_NOT_FOUND]: 'Partida de ajedrez no encontrada.',
  [WsErrorCode.PONG_GAME_NOT_FOUND]: 'Partida de ping-pong no encontrada.',
  [WsErrorCode.SETTLE_PROPOSAL_LOCKED]:
    'Ya marcaste un resultado y no puedes cambiarlo sin disputar.',
  [WsErrorCode.SETTLE_CONSENSUS_FINAL]:
    'Este consenso ya terminó: el duelo está liquidándose o se ha anulado.',
  [WsErrorCode.SETTLE_NOT_SKILL_DUEL]:
    'Este tipo de duelo no admite reportes manuales: se liquida automáticamente en cadena.',
  // S5c (bot-consent-settlement-fix): the replay/expiry path of the bot offer.
  // Before this entry the user who accepted a stale offer saw the generic
  // "Error del servidor" — an uninterpretable response to their explicit
  // consent action.
  [WsErrorCode.BOT_NO_PENDING_OFFER]:
    'La oferta del bot ya no está activa. Pulsa "Buscar oponente" de nuevo.',
} as const);

export type Action =
  | { type: 'WS_MESSAGE'; payload: ServerMessage }
  | { type: 'RESET' }
  | { type: 'RESET_MATCH' }
  | { type: 'CLEAR_PENDING_GAME_START' }
  | { type: 'CLEAR_FORCE_CANCELLED' }
  | { type: 'CLEAR_BOT_OFFER' }
  | { type: 'CLEAR_PENDING_PONG_GAME_START' };
