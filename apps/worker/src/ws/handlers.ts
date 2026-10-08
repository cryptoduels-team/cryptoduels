/**
 * WebSocket message handlers.
 *
 * Routes validated messages to domain handlers.
 * Auth messages are handled in auth-handlers.ts.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ClientMessage, ErrorCode, ServerMessage } from '@cryptoduels/shared/types/message';
import { WsErrorCode, type WsErrorCodeValue } from '@cryptoduels/shared/types/ws-error-codes';
import { WebSocket } from 'ws';
import { enrichContext, runWithContext } from '../infra/async-context.js';
import { logger, WideEvent } from '../logger.js';
// Session re-validation threshold used by _handleMessageBody.
import { AUTH_SESSION_LIFETIME_MS, handleAuthMessage } from './auth-handlers.js';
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
import { logHandlerFailureAndRethrow } from './handler-error.js';
import { checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { claimForReplay, storeOutcome } from './request-id-registry.js';
import { ClientMessageSchema } from './schemas.js';
import type { AuthenticatedWebSocket, HandlerDeps } from './types.js';
import { formatZodErrorTree } from './zod-errors.js';

export { AUTH_SESSION_LIFETIME_MS, handleAuthMessage };

/** Timeout in milliseconds for client requests with a correlationId. */
export const CLIENT_REQUEST_TIMEOUT_MS = 10_000;

/** Message types that require SIWE re-validation (fund-critical actions).
 *
 * duel:choose excluded — it's purely cosmetic (CARA/CRUZ selection for VRF
 * instant games). The outcome is determined by VRF seed, not the player's
 * choice. No escrow, prize, or fund movement involved. See choose.ts.
 */
/** Re-exported so the last-resort catch in ws/server.ts recognises a logged error. */
export { HANDLER_ERROR_LOGGED } from './handler-error.js';
/** Re-export HandlerDeps for consumers of auth handlers. */
export type { HandlerDeps } from './types.js';

/**
 * Commands that move funds and therefore require a fresh SIWE validation.
 * Typed against the message union, so renaming a command in the schema becomes a
 * compile error here instead of silently widening the gate.
 */
const FUND_CRITICAL_TYPES: ReadonlySet<ClientMessage['type']> = new Set([
  'queue:join',
  'chess:resign',
  'pong:resign',
]);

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
    // Request-scoped logging context: every log line emitted while handling
    // this message carries playerId (and, once decoded, correlationId/command),
    // so a busy multi-tenant log stream stays attributable under load.
    await runWithContext({ playerId: ws.address }, async () => {
      try {
        await _handleMessageBody(ws, data, deps);
      } catch (err) {
        // Emits the line inside this scope (see handler-error.ts for why) and
        // marks the error so the outer catch stays silent.
        logHandlerFailureAndRethrow(err);
      }
    });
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

  // Enrich the request-scoped logging context now that the message is decoded.
  enrichContext({
    command: msg.type,
    ...('correlationId' in msg && msg.correlationId ? { correlationId: msg.correlationId } : {}),
  });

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

  // ── Request-id dedup with outcome replay ─────────────────────────
  // Stripe-style idempotent requests: the first request's result is
  // returned regardless of how many times the key is replayed.
  // See https://docs.stripe.com/api/idempotent_requests
  //
  // States:
  //   first  → execute handler, capture messages, store outcome
  //   replay → re-send stored messages (handler NOT executed)
  //   inFlight → claim exists but no outcome yet → DUPLICATE_REQUEST_ID
  let replayPayloads: ServerMessage[] | undefined;
  if ('requestId' in msg && msg.requestId && ws.address && deps.redis) {
    const claimResult = await claimForReplay(
      deps.redis,
      msg.requestId,
      `player:${ws.address}`,
      deps.config.wsRequestIdReplayWindowMs,
    );

    if (claimResult.kind === 'replay') {
      replayPayloads = claimResult.outcome.messages;
    } else if (claimResult.kind === 'inFlight') {
      new WideEvent('ws:command')
        .add('event', 'ws:command')
        .add('requestId', msg.requestId)
        .add('playerId', ws.address)
        .add('command', msg.type)
        .add('outcome', 'rejected')
        .add('errorCode', 'DUPLICATE_REQUEST_ID')
        .warn();
      logger.warn('ws:duplicate_request_id', {
        address: ws.address,
        requestId: msg.requestId,
        type: msg.type,
        state: 'inFlight',
      });
      sendError(ws, 'DUPLICATE_REQUEST_ID');
      return;
    }
    // 'first' → replayPayloads stays undefined, handler will run
  }

  // ── Replay: send stored messages, skip handler ───────────────────
  if (replayPayloads && replayPayloads.length > 0) {
    for (const m of replayPayloads) {
      sendMessage(ws, m);
    }
    return;
  }

  // ── Timeout for request-response patterns ────────────────────────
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

  // ── Capture handler output ───────────────────────────────────────
  // Intercept ws.send to collect every message the handler sends.
  // After handler completion, store the outcome in Redis.
  const sent: ServerMessage[] = [];
  const _origSend = ws.send.bind(ws);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  // biome-ignore lint/suspicious/noExplicitAny: ws.send type is opaque
  ws.send = ((data: any): void => {
    try {
      const parsedMsg = JSON.parse(typeof data === 'string' ? data : String(data));
      sent.push(parsedMsg as ServerMessage);
    } catch {
      // Not JSON — ignore (should not happen with sendMessage usage)
    }
    _origSend(data);
  }) as WebSocket['send'];

  try {
    // ── Route to command/query handlers (CQRS pattern) ─────────────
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
        await handleChessMove(
          ws,
          msg.payload as { duelId: string; move: string; fen: string },
          deps,
        );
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

    // ── Store outcome for future replays (first execution only) ────
    if ('requestId' in msg && msg.requestId && replayPayloads === undefined && deps.redis) {
      await storeOutcome(
        deps.redis,
        msg.requestId,
        // biome-ignore lint/style/noNonNullAssertion: ws.address guaranteed by guard above
        `player:${ws.address!}`,
        deps.config.wsRequestIdReplayWindowMs,
        sent,
      );
    }
  } finally {
    ws.send = _origSend;
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }

  // ── Wide event (canonical log line) ─────────────────────────────
  new WideEvent('ws:command')
    .add('event', 'ws:command')
    .add('playerId', ws.address)
    .add('command', msg.type)
    .add('requestId', 'requestId' in msg ? msg.requestId : undefined)
    .add('outcome', 'ok')
    .info();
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

/**
 * Error-code mapping from internal ErrorCode strings to wire-format WsErrorCodeValue.
 * Keeps the internal ErrorCode enum unchanged while emitting standardized numeric codes.
 */
const ERROR_CODE_MAP: Record<ErrorCode, WsErrorCodeValue> = {
  AUTH_FAILED: WsErrorCode.AUTH_FAILED,
  AUTH_EXPIRED: WsErrorCode.AUTH_EXPIRED,
  QUEUE_FULL: WsErrorCode.QUEUE_FULL,
  ALREADY_IN_QUEUE: WsErrorCode.ALREADY_IN_QUEUE,
  ALREADY_IN_DUEL: WsErrorCode.ALREADY_IN_DUEL,
  INVALID_TIER: WsErrorCode.INVALID_MESSAGE,
  INSUFFICIENT_BALANCE: WsErrorCode.INSUFFICIENT_BALANCE,
  RATE_LIMITED: WsErrorCode.RATE_LIMITED,
  CHOICE_TIMEOUT: WsErrorCode.CHOICE_TIMEOUT,
  CHOICE_INVALID: WsErrorCode.CHOICE_INVALID,
  ILLEGAL_MOVE: WsErrorCode.CHOICE_INVALID,
  NOT_YOUR_TURN: WsErrorCode.INVALID_MESSAGE,
  CHESS_GAME_NOT_FOUND: WsErrorCode.CHESS_GAME_NOT_FOUND,
  PONG_GAME_NOT_FOUND: WsErrorCode.PONG_GAME_NOT_FOUND,
  INVALID_JSON: WsErrorCode.PROTOCOL_ERROR,
  INVALID_MESSAGE: WsErrorCode.INVALID_MESSAGE,
  UNKNOWN_MESSAGE_TYPE: WsErrorCode.INVALID_MESSAGE,
  ALREADY_AUTHENTICATED: WsErrorCode.AUTH_FAILED,
  INTERNAL_ERROR: WsErrorCode.INTERNAL_ERROR,
  COOLDOWN_ACTIVE: WsErrorCode.COOLDOWN_ACTIVE,
  DUPLICATE_REQUEST_ID: WsErrorCode.INVALID_MESSAGE,
  // The client's address failed validation. 4002 (INVALID_MESSAGE) is the
  // accurate wire code — the SIWE message itself is invalid — and it is a code
  // the frontend already handles, so no shared-contract change is needed.
  INVALID_ADDRESS: WsErrorCode.INVALID_MESSAGE,
};

/** Send an error message to a WebSocket — maps internal codes to wire-format WsErrorCodeValue. */
export function sendError(ws: WebSocket, code: ErrorCode): void {
  const wireCode = ERROR_CODE_MAP[code] ?? WsErrorCode.INTERNAL_ERROR;
  sendMessage(ws, { type: 'error', payload: { code: wireCode } });
}
