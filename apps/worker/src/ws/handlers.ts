/**
 * WebSocket message handlers.
 *
 * Routes validated messages to domain handlers.
 * Auth messages are handled in auth-handlers.ts.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import { AUTH_SESSION_LIFETIME_MS } from './auth-handlers.js';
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
import { checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { ClientMessageSchema } from './schemas.js';
import type { AuthenticatedWebSocket } from './types.js';
import { formatZodErrorTree } from './zod-errors.js';

// Re-export the HandlerDeps type — consumers of auth handlers need it.
export type { HandlerDeps } from './auth-handlers.js';
// Re-export auth handlers for consumers that need them.
// Session re-validation threshold used by _handleMessageBody.
export { AUTH_SESSION_LIFETIME_MS, handleAuthMessage } from './auth-handlers.js';

/** Timeout in milliseconds for client requests with a correlationId. */
export const CLIENT_REQUEST_TIMEOUT_MS = 10_000;

/** Message types that require SIWE re-validation (fund-critical actions).
 *
 * duel:choose excluded — it's purely cosmetic (CARA/CRUZ selection for VRF
 * instant games). The outcome is determined by VRF seed, not the player's
 * choice. No escrow, prize, or fund movement involved. See choose.ts.
 */
const FUND_CRITICAL_TYPES = new Set<string>(['queue:join', 'chess:resign', 'pong:resign']);

/** Handler dependencies. Defined in auth-handlers.ts and re-exported for consumers. */
export type { HandlerDeps } from './auth-handlers.js';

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
