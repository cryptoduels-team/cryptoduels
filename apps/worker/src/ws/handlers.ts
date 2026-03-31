/**
 * WebSocket message handlers.
 *
 * Routes validated messages to domain handlers.
 * Auth messages are handled separately before authentication completes.
 */

import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import { checkRateLimit, MAX_VIOLATIONS } from './rate-limiter.js';
import { ClientMessageSchema, AuthMessageSchema } from './schemas.js';
import type { AuthenticatedWebSocket } from './types.js';
import type { SessionManager } from './sessions.js';
import type { SiweVerifier } from '../auth/siwe.js';
import type { MatchmakingQueue } from '../matchmaking/queue.js';
import type { DuelCreator } from '../duels/creator.js';
import type { Config } from '../config.js';
import type { PublicClient } from 'viem';
import { scheduleBotMatch, cancelBotMatch } from '../matchmaking/bot.js';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import { INSTANT_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import { vaultAbi } from '../operator/abi.js';
import { DuelStateManager } from '../duels/state.js';
import crypto from 'node:crypto';

export interface HandlerDeps {
  readonly sessions: SessionManager;
  readonly siweVerifier: SiweVerifier;
  readonly matchmaking: MatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly duelState: DuelStateManager;
  readonly config: Config;
  readonly publicClient: PublicClient;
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

  // Auth successful
  ws.authenticated = true;
  ws.address = authResult.address.toLowerCase();
  if (ws.authTimeout) {
    clearTimeout(ws.authTimeout);
    ws.authTimeout = undefined;
  }

  deps.sessions.register(ws.address, ws);

  const correlationId = crypto.randomUUID();
  sendMessage(ws, {
    type: 'auth:success',
    correlationId,
    payload: { address: ws.address as `0x${string}` },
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
  let parsed: unknown;
  try {
    parsed = JSON.parse(data.toString());
  } catch {
    sendError(ws, 'INVALID_JSON');
    return;
  }

  const result = ClientMessageSchema.safeParse(parsed);
  if (!result.success) {
    logger.warn('ws:invalid_message', {
      address: ws.address,
      errors: result.error.issues.map((i) => i.message),
    });
    sendError(ws, 'INVALID_MESSAGE');
    return;
  }

  const msg = result.data;

  // Rate limit check (skip for auth — already handled before this function)
  if (msg.type !== 'auth:siwe') {
    if (!checkRateLimit(ws, msg.type)) {
      ws.rateLimitViolations++;
      sendError(ws, 'RATE_LIMITED');
      if (ws.rateLimitViolations >= MAX_VIOLATIONS) {
        ws.close(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
      }
      return;
    }
  }

  // Route to handler
  switch (msg.type) {
    case 'queue:join':
      await handleQueueJoin(ws, msg.payload, deps);
      break;
    case 'queue:leave':
      handleQueueLeave(ws, deps);
      break;
    case 'duel:choose':
      // Cosmetic choice only — VRF determines outcome. See GitHub issue #104.
      logger.info('duel:choose', {
        address: ws.address,
        duelId: msg.payload.duelId,
        choice: msg.payload.choice,
      });
      break;
    case 'ack':
      // Client acknowledged a critical message — log for delivery tracking
      logger.debug('ws:ack', { address: ws.address, correlationId: msg.correlationId });
      break;
    case 'ping':
      sendMessage(ws, { type: 'pong' });
      break;
    case 'auth:siwe':
      // Should never reach here — auth is handled before authentication
      sendError(ws, 'ALREADY_AUTHENTICATED');
      break;
    default:
      sendError(ws, 'UNKNOWN_MESSAGE_TYPE');
  }
}

/** Join the matchmaking queue for a specific tier */
async function handleQueueJoin(
  ws: AuthenticatedWebSocket,
  payload: { tier: number; gameType?: number },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  const tier = TIERS.find((t) => t.id === payload.tier);
  if (!tier) {
    sendError(ws, 'INVALID_TIER');
    return;
  }

  // For instant games, server assigns game type randomly if not specified
  const gameType = payload.gameType ?? pickRandomInstantGame();

  let result = deps.matchmaking.addPlayer(ws.address, tier.id, gameType);

  // If rejected due to stale in-memory inDuel state, verify on-chain
  if (!result.success && result.errorCode === 'ALREADY_IN_DUEL') {
    try {
      const onChainInDuel = await deps.publicClient.readContract({
        address: deps.config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [ws.address as `0x${string}`],
      });
      if (!onChainInDuel) {
        // Stale in-memory state — clear it and retry
        logger.info('duel:stale_state_detected', {
          address: ws.address,
          action: 'clearing_stale_duel',
        });
        deps.duelState.clearPlayerDuels(ws.address);
        deps.matchmaking.clearDuel(ws.address);
        result = deps.matchmaking.addPlayer(ws.address, tier.id, gameType);
      }
    } catch (err) {
      logger.error('duel:on_chain_check_failed', {
        address: ws.address,
        error: err instanceof Error ? err.message : String(err),
      });
      // If RPC fails, fall through with the original rejection (safe default)
    }
  }

  if (!result.success) {
    sendError(ws, result.errorCode!);
    return;
  }

  const correlationId = crypto.randomUUID();
  sendMessage(ws, {
    type: 'queue:joined',
    correlationId,
    payload: {
      gameType,
      tier: tier.id,
      position: result.position!,
    },
  });

  // Check for match
  const match = deps.matchmaking.tryMatch(tier.id, gameType);
  if (match) {
    // Cancel any pending bot timer for this queue — real match found
    cancelBotMatch(tier.id, gameType);

    logger.info('match:found', {
      player1: match.player1,
      player2: match.player2,
      tier: tier.id,
      gameType,
    });

    // ANTI-PATTERN PREVENTION: Do NOT send match:found here — only match:pending.
    // The authoritative match:found with duelId comes from EventProcessor when
    // the DuelCreated on-chain event is confirmed. Sending it here would cause
    // duplicate notifications with stale/missing duelIds.
    deps.sessions.notifyPlayers([match.player1, match.player2], {
      type: 'match:pending',
      payload: {
        gameType,
        tier: tier.id,
      },
    });

    // Trigger duel creation on-chain
    deps.duelCreator
      .createDuel(match.player1, match.player2, gameType, tier.id)
      .catch((err) => {
        logger.error('duel:create_failed', {
          player1: match.player1,
          player2: match.player2,
          error: err instanceof Error ? err.message : String(err),
        });

        // On failure, clear inDuel status so both players can re-queue
        deps.matchmaking.clearDuel(match.player1);
        deps.matchmaking.clearDuel(match.player2);

        // Notify players that the match failed
        deps.sessions.notifyPlayers([match.player1, match.player2], {
          type: 'duel:cancelled',
          correlationId: crypto.randomUUID(),
          payload: {
            duelId: '0',
            reason: 'Duel creation failed',
          },
        });
      });
  } else {
    // No immediate match — schedule bot join after delay
    scheduleBotMatch(tier.id, gameType, {
      matchmaking: deps.matchmaking,
      duelCreator: deps.duelCreator,
      sessions: deps.sessions,
      publicClient: deps.publicClient,
      config: deps.config,
    });
  }
}

/** Leave the matchmaking queue */
function handleQueueLeave(ws: AuthenticatedWebSocket, deps: HandlerDeps): void {
  if (!ws.address) return;

  // Cancel any pending bot timer — the waiting player left
  // We don't know which tier+gameType they were in, but removePlayer handles cleanup.
  // Bot timers are per queue key, so we iterate all pending timers is not needed;
  // the bot timer will fire and see an empty queue, doing nothing.
  deps.matchmaking.removePlayer(ws.address);
  sendMessage(ws, { type: 'queue:left' });
}

/** Pick a random instant game type using crypto-safe randomness */
function pickRandomInstantGame(): number {
  const idx = crypto.randomInt(INSTANT_GAME_TYPES.length);
  return INSTANT_GAME_TYPES[idx]!;
}

/** Send a typed message to a WebSocket */
function sendMessage(ws: WebSocket, payload: object): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/** Send an error message to a WebSocket — code only, never reflect client data */
function sendError(ws: WebSocket, code: string): void {
  sendMessage(ws, { type: 'error', payload: { code } });
}
