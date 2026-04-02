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
import { INSTANT_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import { vaultAbi } from '../../operator/abi.js';
import { logger } from '../../logger.js';
import { createDuelSaga } from '../saga/create-duel-saga.js';
import crypto from 'node:crypto';

/** Pick a random instant game type using crypto-safe randomness */
function pickRandomInstantGame(): number {
  const idx = crypto.randomInt(INSTANT_GAME_TYPES.length);
  return INSTANT_GAME_TYPES[idx];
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

  const gameType = payload.gameType ?? pickRandomInstantGame();

  let result = await deps.matchmaking.addPlayer(ws.address, tier.id, gameType);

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
        result = await deps.matchmaking.addPlayer(ws.address, tier.id, gameType);
      }
    } catch (err) {
      logger.error('duel:on_chain_check_failed', {
        address: ws.address,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (!result.success) {
    sendError(ws, result.errorCode!);
    return;
  }

  sendMessage(ws, {
    type: 'queue:joined',
    correlationId: crypto.randomUUID(),
    payload: { gameType, tier: tier.id, position: result.position! },
  });

  // Emit MatchmakingUpdated for stats broadcaster
  deps.bus?.emit('MatchmakingUpdated', {
    tierId: tier.id,
    gameType,
    queueDepth: await deps.matchmaking.queueDepth(tier.id, gameType),
  });

  // Try immediate match
  const match = await deps.matchmaking.tryMatch(tier.id, gameType);
  if (match) {
    cancelBotMatch(tier.id, gameType);
    await createDuelSaga(match, gameType, tier.id, deps);
  } else {
    scheduleBotMatch(tier.id, gameType, {
      matchmaking: deps.matchmaking,
      duelCreator: deps.duelCreator,
      sessions: deps.sessions,
      publicClient: deps.publicClient,
      config: deps.config,
    });
  }
}
