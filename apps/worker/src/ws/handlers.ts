/**
 * WebSocket message handlers.
 *
 * Routes validated messages to domain handlers.
 * Auth messages are handled in auth-handlers.ts.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/types/message';
import type { WebSocket } from 'ws';
import type { z } from 'zod';
import { enrichContext, runWithContext } from '../infra/async-context.js';
import { timeOp } from '../infra/telemetry.js';
import { logger, WideEvent } from '../logger.js';
// Session re-validation threshold used by _handleMessageBody.
import { AUTH_SESSION_LIFETIME_MS, handleAuthMessage } from './auth-handlers.js';
import { CLOSE_CODES } from './close-codes.js';
import { handleBotAccepted } from './commands/bot-accepted.js';
import { handleChessDrawAccept, handleChessDrawOffer } from './commands/chess-draw.js';
import { handleChessMove } from './commands/chess-move.js';
import { handleChessResign } from './commands/chess-resign.js';
import { handleChoose } from './commands/choose.js';
import { handleJoinQueue } from './commands/join-queue.js';
import { handleLeaveQueue } from './commands/leave-queue.js';
import { handlePongPaddleInput } from './commands/pong-input.js';
import { handlePongResign } from './commands/pong-resign.js';
import { handleSettleReport, handleSettleReset } from './commands/settle.js';
import { isDuplicateWsMessage } from './dedup.js';
import { logHandlerFailureAndRethrow } from './handler-error.js';
import { checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { claimForReplay, storeOutcome } from './request-id-registry.js';
import { ClientMessageSchema } from './schemas.js';
import { sendError, sendMessage } from './send-messages.js';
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
 * Typed against the parsed message union, so renaming a command in the schema
 * becomes a compile error here instead of silently widening the gate.
 *
 * Note the type is derived from `ClientMessageSchema` (the schema the handler
 * actually parses with), not from the `ClientMessage` type re-exported by
 * `@cryptoduels/shared`. The two have drifted: the worker schema accepts
 * `commit:submit` and `reveal:submit`, while the shared type does not list
 * them. Typing against the shared type narrowed the gate and broke the build.
 */
type ParsedClientMessage = z.infer<typeof ClientMessageSchema>;
type FundCriticalType = ParsedClientMessage['type'];

const FUND_CRITICAL_TYPES: ReadonlySet<FundCriticalType> = new Set([
  'queue:join',
  'chess:resign',
  'pong:resign',
  // Settlement consensus: `settle:report` triggers on-chain settlement (agreement)
  // or the void path (disagreement) — both move funds, so a fresh SIWE is
  // required. `settle:reset` only clears a stale proposal and is intentionally
  // NOT fund-critical (EWIO: any depositor may reset at low cost).
  'settle:report',
  // Commit-reveal reports a txHash for an on-chain commitChoice/revealChoice, so
  // the request is fund-adjacent by nature. No handler consumes them yet, which
  // is exactly why they belong here now: if one is wired without a fresh SIWE
  // check, the gate would already be closed rather than opened by omission.
  'commit:submit',
  'reveal:submit',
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

  const serializer = deps.messageSerializer;
  if (serializer && ws.address) {
    await timeOp('ws.message', () => serializer.enqueue(ws.address as string, handler));
  } else {
    await timeOp('ws.message', handler);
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
  // ws.send's real parameter union, restated locally: @types/ws declares
  // BufferLike as a module-private type (not exported). This mirror is exact
  // today and `send` itself is what the cast preserves — a future @types/ws
  // widening fails loudly here, not silently at runtime.
  type SendBufferLike =
    | string
    | Buffer
    | number
    | ArrayBufferView
    | ArrayBuffer
    | SharedArrayBuffer;
  ws.send = ((data: SendBufferLike): void => {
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
      case 'queue:bot_accepted':
        await handleBotAccepted(ws, deps);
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

      // --- Settlement consensus commands (skill duels) ---
      case 'settle:report':
        await handleSettleReport(ws, msg.payload, deps);
        break;
      case 'settle:reset':
        await handleSettleReset(ws, msg.payload as { duelId: string }, deps);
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

export { sendError, sendMessage };
