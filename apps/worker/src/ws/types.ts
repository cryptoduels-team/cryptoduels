/**
 * Extended WebSocket type with authentication and lifecycle metadata,
 * and shared handler dependencies for WS message handlers.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import type { WebSocket } from 'ws';
import type { SiweVerifier } from '../auth/siwe.js';
import type { ChessBot } from '../chess/bot.js';
import type { ChessGameManager } from '../chess/game-manager.js';
import type { FencingToken } from '../concurrency/fencing-token.js';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { PongGameManager } from '../games/pong/game-manager.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import type { PlayerMutex } from '../infra/player-mutex.js';
import type { SettlementController } from '../settlement/controller.js';
import type { DeliveryManager } from './delivery-manager.js';
import type { MessageSerializer } from './message-serializer.js';
import type { ResumeTokenStore } from './resume-tokens.js';
import type { SessionManager } from './sessions.js';

export interface AuthenticatedWebSocket extends WebSocket {
  /** Player address (lowercase, set after SIWE auth) */
  address?: `0x${string}`;
  /** Whether SIWE auth has been completed */
  authenticated: boolean;
  /** Timestamp when connection was established */
  connectedAt: number;
  /** Set to true on connect and pong; set to false before each ping */
  isAlive: boolean;
  /** Timer that closes connection if auth not completed within timeout */
  authTimeout?: ReturnType<typeof setTimeout>;
  /** Number of rate-limit violations */
  rateLimitViolations: number;
  /** The nonce sent to this client for SIWE verification */
  expectedNonce?: string;
  /**
   * Release the connections-by-IP slot held by this socket. Attached by the
   * upgrade handler; invoked by `handleAuthMessage` the moment SIWE auth
   * succeeds so the pre-auth DoS budget is returned to the pool. Idempotent —
   * the handler clears the field after the first call, and the close handler
   * skips its own decrement when this field is undefined.
   */
  releaseIpCapSlot?: () => void;
  /** Timestamp of last SIWE re-validation — 0 = not yet validated (forces re-auth on first critical action) */
  lastAuthValidation: number;
  /** Sequence number from the client on resume — used to track message ordering. */
  lastSeq?: number;
  /** Timer that periodically re-validates the SIWE session every 30 min. Cleared on close. */
  reauthTimer?: ReturnType<typeof setInterval>;
}

/**
 * Dependencies shared by all WS message handlers (auth + command handlers).
 */
export interface HandlerDeps {
  readonly redis?: Redis;
  readonly sessions: SessionManager;
  readonly siweVerifier: SiweVerifier;
  readonly matchmaking: IMatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly duelState: DuelStateManager;
  readonly config: Config;
  readonly publicClient: PublicClient;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
  readonly playerMutex?: PlayerMutex | null;
  readonly chessManager?: ChessGameManager;
  readonly chessBot?: ChessBot;
  // @security PongGameManager holds the authoritative server-side state for Pong
  // duels — paddle inputs, replay log, and forfeit timer. Optional to keep the
  // type narrowable for unit tests that don't exercise the Pong path.
  readonly pongManager?: PongGameManager;
  // @security SettlementController owns the skill-duel settlement consensus
  // (first-tap-locks, void-on-disagreement, T3 submission trigger). Optional for
  // the same reason as pongManager: unit tests narrow the deps.
  readonly settlement?: SettlementController;
  /** Optional message serializer for per-player ordering. */
  readonly messageSerializer?: MessageSerializer;
  /** Optional resume-token store for session resumption auth. */
  readonly resumeTokenStore?: ResumeTokenStore;
  /** Called after saga compensation re-queues players — used to reschedule bot matches */
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  /**
   * B1 (bot-consent-settlement-fix) seams — executeBotMatch's on-chain entry.
   * Production leaves both unset: the entry pre-flight reads queueEntryOf via
   * the public client and the bot wallet client is built from BOT_PRIVATE_KEY.
   */
  readonly onChainQueueEntry?: import('../matchmaking/bot-enter-queue.js').BotEnterQueueDeps['onChainQueueEntry'];
  readonly botWalletClient?: import('../matchmaking/bot-enter-queue.js').BotEnterQueueDeps['walletClient'];
  /** Optional matchmaking pause controller for autonomous queue pause/resume */
  readonly pauseController?: import('../matchmaking/pause-controller.js').MatchmakingPauseController;
  /** Fencing token for SIWE re-validation deduplication. */
  readonly fencingToken?: FencingToken;
  /** Called after SIWE auth succeeds (e.g. to arm a revalidation timer). */
  readonly onAuthenticated?: (ws: AuthenticatedWebSocket) => void;
}
