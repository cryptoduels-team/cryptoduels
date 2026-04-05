/**
 * Command: queue:join — player joins the matchmaking queue.
 *
 * Responsibilities:
 *   1. Validate tier
 *   2. Add to matchmaking queue (with stale-state recovery)
 *   3. Try immediate match
 *   4. If match: trigger duel creation saga
 *   5. If no match: schedule bot opponent
 */
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage, sendError } from '../handlers.js';
import { scheduleBotMatch, cancelBotMatch } from '../../matchmaking/bot.js';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import { INSTANT_GAME_TYPES, GameType } from '@cryptoduels/shared/src/types/duel.js';
import { vaultAbi } from '../../operator/abi.js';
import { logger } from '../../logger.js';
import { createDuelSaga } from '../saga/create-duel-saga.js';
import crypto from 'node:crypto';

/** Valid GameType numeric values, derived from the shared enum. */
const VALID_GAME_TYPES = new Set<number>(Object.values(GameType));

/** Pick a random instant game type using crypto-safe randomness */
function pickRandomInstantGame(): GameType {
  const idx = crypto.randomInt(INSTANT_GAME_TYPES.length);
  return INSTANT_GAME_TYPES[idx]!;
}

export async function handleJoinQueue(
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

  const rawGameType = payload.gameType ?? pickRandomInstantGame();
  if (!VALID_GAME_TYPES.has(rawGameType)) {
    sendError(ws, 'CHOICE_INVALID');
    return;
  }
  const gameType = rawGameType as GameType;

  // Use player mutex when available (Redis) to prevent race conditions
  const mutex = deps.playerMutex;
  if (mutex) {
    const release = await mutex.acquire(ws.address);
    if (!release) {
      sendError(ws, 'RATE_LIMITED');
      return;
    }
    try {
      await doJoinQueue(ws, tier.id, gameType, deps);
    } finally {
      await release();
    }
  } else {
    await doJoinQueue(ws, tier.id, gameType, deps);
  }
}

async function doJoinQueue(
  ws: AuthenticatedWebSocket,
  tierId: number,
  gameType: GameType,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  let result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);

  // Stale-state recovery: if rejected with ALREADY_IN_DUEL, verify on-chain
  if (!result.success && result.errorCode === 'ALREADY_IN_DUEL') {
    try {
      const onChainInDuel = await deps.publicClient.readContract({
        address: deps.config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [ws.address as `0x${string}`],
      });
      if (!onChainInDuel) {
        logger.info('duel:stale_state_detected', {
          address: ws.address,
          action: 'clearing_stale_duel',
        });
        deps.duelState.clearPlayerDuels(ws.address);
        await deps.matchmaking.clearDuel(ws.address);
        result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);
      }
    } catch (err) {
      logger.error('duel:on_chain_check_failed', {
        address: ws.address,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Auto-leave old queue and retry: handles cancel race, unmount without
  // queue:leave, WS reconnect losing the leave message, rapid navigation.
  if (!result.success && result.errorCode === 'ALREADY_IN_QUEUE') {
    const queueInfo = await deps.matchmaking.getPlayerQueueInfo(ws.address);
    if (queueInfo) {
      cancelBotMatch(queueInfo.tierId, queueInfo.gameType);
    }
    await deps.matchmaking.removePlayer(ws.address);

    logger.info('queue:auto_leave_and_retry', {
      address: ws.address,
      oldQueue: queueInfo ? `tier${queueInfo.tierId}_game${queueInfo.gameType}` : 'unknown',
      newQueue: `tier${tierId}_game${gameType}`,
    });

    result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);
    if (!result.success) {
      sendError(ws, result.errorCode ?? 'MATCHMAKING_ERROR');
      return;
    }
  }

  if (!result.success) {
    sendError(ws, result.errorCode);
    return;
  }

  sendMessage(ws, {
    type: 'queue:joined',
    correlationId: crypto.randomUUID(),
    payload: { gameType, tier: tierId, position: result.position },
  });

  // Emit MatchmakingUpdated for stats broadcaster
  deps.bus?.emit('MatchmakingUpdated', {
    tierId,
    gameType,
    queueDepth: await deps.matchmaking.queueDepth(tierId, gameType),
  });

  // Try immediate match
  const match = await deps.matchmaking.tryMatch(tierId, gameType);
  if (match) {
    cancelBotMatch(tierId, gameType);
    await createDuelSaga(match, gameType, tierId, deps);
  } else {
    scheduleBotMatch(tierId, gameType, {
      matchmaking: deps.matchmaking,
      duelCreator: deps.duelCreator,
      sessions: deps.sessions,
      publicClient: deps.publicClient,
      config: deps.config,
    });
  }
}
