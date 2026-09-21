/**
 * WebSocket message handlers.
 *
 * Routes validated messages to domain handlers.
 * Auth messages are handled separately before authentication completes.
 */

import { generateUlidBranded } from '@cryptoduels/shared/src/lib/ulid.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { normalizeAddress } from '@cryptoduels/shared/src/validation/normalize-address.js';
import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { WebSocket } from 'ws';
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
import { logger, WideEvent } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import { handleChessDrawAccept, handleChessDrawOffer } from './commands/chess-draw.js';
import { handleChessMove } from './commands/chess-move.js';
import { handleChessResign } from './commands/chess-resign.js';
import { handleChoose } from './commands/choose.js';
import { handleJoinQueue } from './commands/join-queue.js';
import { handleLeaveQueue } from './commands/leave-queue.js';
import { handlePongPaddleInput } from './commands/pong-input.js';
import { handlePongResign } from './commands/pong-resign.js';
import { isDuplicateWsMessage } from './dedup.js';
import type { DeliveryManager } from './delivery-manager.js';
import type { MessageSerializer } from './message-serializer.js';
import { checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { AuthMessageSchema, ClientMessageSchema } from './schemas.js';
import type { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';
import { formatZodErrorTree } from './zod-errors.js';

/** Timeout in milliseconds for client requests with a correlationId. */
export const CLIENT_REQUEST_TIMEOUT_MS = 10_000;

/** Message types that require SIWE re-validation (fund-critical actions).
 *
 * duel:choose excluded — it's purely cosmetic (CARA/CRUZ selection for VRF
 * instant games). The outcome is determined by VRF seed, not the player's
 * choice. No escrow, prize, or fund movement involved. See choose.ts.
 */
const FUND_CRITICAL_TYPES = new Set<string>(['queue:join', 'chess:resign', 'pong:resign']);

/**
 * Session lifetime before re-validation is required (30 minutes).
 * On-demand check before fund-critical actions — not a periodic timer.
 */
const AUTH_SESSION_LIFETIME_MS = 30 * 60 * 1000;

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
  /** Optional message serializer for per-player ordering. */
  readonly messageSerializer?: MessageSerializer;
  /** Called after saga compensation re-queues players — used to reschedule bot matches */
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  /** Optional matchmaking pause controller for autonomous queue pause/resume */
  readonly pauseController?: import('../matchmaking/pause-controller.js').MatchmakingPauseController;
  /** Fencing token for SIWE re-validation deduplication. */
  readonly fencingToken?: FencingToken;
  /** Called after SIWE auth succeeds (e.g. to arm a revalidation timer). */
  readonly onAuthenticated?: (ws: AuthenticatedWebSocket) => void;
}

/**
 * Handle auth message from unauthenticated connection.
 * On success: register session, clear auth timeout, send auth_success.
 * On failure: close with 4001.
 */
export async function handleAuthMessage(
  ws: AuthenticatedWebSocket,
  data: Buffer,
  deps: HandlerDeps,
): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const result = AuthMessageSchema.safeParse(parsed);
  if (!result.success) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  if (!ws.expectedNonce) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  const authResult = await deps.siweVerifier.verify(
    result.data.payload.message,
    result.data.payload.signature,
    ws.expectedNonce,
  );

  if (!authResult.success || !authResult.address) {
    ws.close(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    return;
  }

  // Auth successful — validate EIP-55 checksum before normalizing
  ws.authenticated = true;
  const address = normalizeAddress(authResult.address);
  ws.address = address;
  ws.lastAuthValidation = Date.now();
  // Store lastSeq for future replay delivery (deferred: requires outbound buffer).
  if (result.data.lastSeq !== undefined) {
    ws.lastSeq = result.data.lastSeq;
  }
  if (ws.authTimeout) {
    clearTimeout(ws.authTimeout);
    ws.authTimeout = undefined;
  }
  // Release the pre-auth IP-cap slot so users behind the same NAT can still
  // reach the upgrade handler. The pre-auth cap exists to absorb connection
  // flooding by anonymous peers — a verified wallet has already paid that
  // entry cost, so it doesn't need to hold the slot for the rest of its session.
  ws.releaseIpCapSlot?.();

  // Notify server that auth succeeded (e.g. to arm reauth timer)
  deps.onAuthenticated?.(ws);

  deps.sessions.register(address, ws);
  // @security Funds path: cancel any pending Pong forfeit timer armed by the
  // close handler when the player dropped. Without this, a player who
  // reconnects within the 5s grace window still auto-forfeits and loses
  // their escrow to the opponent. handleReconnect is a no-op when there is
  // no active Pong game for this address.
  deps.pongManager?.handleReconnect(address, ws);

  // Wide event: canonical log line for auth — all context in ONE line
  new WideEvent('auth:success').add('address', address).add('timestamp', Date.now()).info();

  const correlationId = generateUlidBranded();
  sendMessage(ws, {
    type: 'auth:success',
    correlationId,
    payload: { address },
  });
}

/**
 * Handle message from authenticated connection.
 * Validates with Zod, rate-limits, and routes to domain handler.
 */
export async function handleMessage(
  ws: AuthenticatedWebSocket,
  data: Buffer,
  deps: HandlerDeps,
): Promise<void> {
  const handler = async (): Promise<void> => {
    await _handleMessageBody(ws, data, deps);
  };

  if (deps.messageSerializer && ws.address) {
    await deps.messageSerializer.enqueue(ws.address, handler);
  } else {
    await handler();
  }
}

async function _handleMessageBody(
  ws: AuthenticatedWebSocket,
  data: Buffer,
  deps: HandlerDeps,
): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    ws.rateLimitViolations++;
    sendError(ws, 'INVALID_JSON');
    if (ws.rateLimitViolations >= MAX_VIOLATIONS) {
      ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
    }
    return;
  }

  const result = ClientMessageSchema.safeParse(parsed);
  if (!result.success) {
    ws.rateLimitViolations++;
    logger.warn('ws:invalid_message', {
      address: ws.address,
      errors: formatZodErrorTree(result.error),
    });
    sendError(ws, 'INVALID_MESSAGE');
    if (ws.rateLimitViolations >= MAX_VIOLATIONS) {
      ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
    }
    return;
  }

  const msg = result.data;

  // Rate limit check — auth:siwe from an authenticated socket is a protocol
  // violation and counts toward the bucket like any other message type.
  if (!checkRateLimit(ws, msg.type)) {
    ws.rateLimitViolations++;
    sendError(ws, 'RATE_LIMITED');
    if (ws.rateLimitViolations >= MAX_VIOLATIONS) {
      ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
    }
    return;
  }

  // Dedup by correlationId — skip duplicate messages from same player.
  // correlationId is optional; clients that include it get idempotent processing.
  if ('correlationId' in msg && msg.correlationId && ws.address) {
    if (deps.redis && (await isDuplicateWsMessage(deps.redis, ws.address, msg.correlationId))) {
      logger.info('ws:duplicate_message', {
        address: ws.address,
        correlationId: msg.correlationId,
        type: msg.type,
      });
      return;
    }
  }

  // @security SIWE re-validation: on-demand check before fund-critical actions.
  // If the session is older than AUTH_SESSION_LIFETIME_MS, close with 4010.
  if (FUND_CRITICAL_TYPES.has(msg.type)) {
    const now = Date.now();
    if (ws.lastAuthValidation === 0 || now - ws.lastAuthValidation > AUTH_SESSION_LIFETIME_MS) {
      logger.warn('ws:revalidation_required', {
        address: ws.address,
        connectedAt: ws.connectedAt,
        lastAuthValidation: ws.lastAuthValidation,
        messageType: msg.type,
      });
      sendError(ws, 'AUTH_EXPIRED');
      ws.close(CLOSE_CODES.AUTH_EXPIRED, 'Session expired - re-auth required');
      return;
    }
  }

  // Timeout for request-response patterns with correlationId.
  // If the handler does not complete within CLIENT_REQUEST_TIMEOUT_MS,
  // send an error response carrying the original correlationId.
  const correlationId = 'correlationId' in msg ? msg.correlationId : undefined;

  const sendTimeoutError = (): void => {
    const body = JSON.stringify({
      type: 'error',
      correlationId,
      payload: { code: 'INTERNAL_ERROR' as ErrorCode },
    });
    sendMessage(ws, JSON.parse(body) as ServerMessage);
  };

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  if (correlationId && msg.type !== 'queue:join') {
    timeoutId = setTimeout(sendTimeoutError, CLIENT_REQUEST_TIMEOUT_MS);
    if (typeof timeoutId === 'object' && timeoutId !== null && 'unref' in timeoutId) {
      (timeoutId as { unref: () => void }).unref();
    }
  }

  // Route to command/query handlers (CQRS pattern)
  switch (msg.type) {
    // --- Commands (mutate state) ---
    case 'queue:join':
      await handleJoinQueue(
        ws,
        {
          tier: (msg.payload as { tier: number }).tier,
          gameType: (msg.payload as { gameType?: GameType }).gameType,
          correlationId: 'correlationId' in msg ? msg.correlationId : undefined,
        } as { tier: number; gameType?: GameType; correlationId?: string },
        deps,
      );
      break;
    case 'queue:leave':
      await handleLeaveQueue(ws, deps);
      break;
    case 'duel:choose':
      handleChoose(ws, {
        ...(msg.payload as { duelId: string; choice: string }),
        requestId: 'requestId' in msg ? (msg as { requestId: string }).requestId : undefined,
      });
      break;

    // --- Chess commands ---
    case 'chess:move':
      await handleChessMove(ws, msg.payload as { duelId: string; move: string; fen: string }, deps);
      break;
    case 'chess:resign':
      await handleChessResign(ws, msg.payload as { duelId: string }, deps);
      break;
    case 'chess:draw_offer':
      await handleChessDrawOffer(ws, msg.payload as { duelId: string }, deps);
      break;
    case 'chess:draw_accept':
      await handleChessDrawAccept(ws, msg.payload as { duelId: string }, deps);
      break;

    // --- Pong commands ---
    case 'pong:paddle_input':
      await handlePongPaddleInput(ws, msg.payload, deps);
      break;
    case 'pong:resign':
      await handlePongResign(ws, msg.payload as { duelId: string }, deps);
      break;

    // --- Protocol messages ---
    case 'ack':
      // Acknowledge critical message — delivery manager + log
      if (deps.deliveryManager && correlationId) {
        deps.deliveryManager.acknowledge(correlationId);
      }
      logger.debug('ws:ack', { address: ws.address, correlationId: msg.correlationId });
      break;
    case 'ping':
      sendMessage(ws, { type: 'pong' });
      break;
    case 'auth:siwe':
      sendError(ws, 'ALREADY_AUTHENTICATED');
      break;
    default:
      sendError(ws, 'UNKNOWN_MESSAGE_TYPE');
  }

  if (timeoutId !== undefined) clearTimeout(timeoutId);
}

// Handlers extracted to CQRS commands:
// queue:join  → ws/commands/join-queue.ts (handleJoinQueue)
// queue:leave → ws/commands/leave-queue.ts (handleLeaveQueue)
// duel:choose → ws/commands/choose.ts (handleChoose)
// Saga: duel creation → ws/saga/create-duel-saga.ts

/** Send a typed message to a WebSocket */
export function sendMessage(ws: WebSocket, payload: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/** Send an error message to a WebSocket — code only, never reflect client data */
export function sendError(ws: WebSocket, code: ErrorCode): void {
  sendMessage(ws, { type: 'error', payload: { code } });
}
