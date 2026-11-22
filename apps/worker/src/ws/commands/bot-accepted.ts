/**
 * Command: queue:bot_accepted — constitution #8 consent decision (T2).
 *
 * The client accepted a `queue:bot_offered` proposal. The offer is single-use:
 * consumeBotOffer returns the offered (tier, gameType) exactly once, or null
 * when there is no live offer (already consumed, expired, or never offered).
 * A null here is an error (BOT_NO_PENDING_OFFER), NOT an injection — the bot
 * must never pair on an unverifiable consent.
 */

import { logger } from '../../logger.js';
import { executeBotMatch } from '../../matchmaking/bot.js';
import { consumeBotOffer } from '../../matchmaking/bot-offer.js';
import { sendError } from '../send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from '../types.js';

export async function handleBotAccepted(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  const offer = consumeBotOffer(ws.address);
  if (!offer) {
    logger.warn('bot_consent:accept_failed_no_offer', { playerId: ws.address });
    sendError(ws, 'BOT_NO_PENDING_OFFER');
    return;
  }

  logger.info('bot_consent:accepted', {
    playerId: ws.address,
    tierId: offer.tier,
    gameType: offer.gameType,
  });

  // The human is OUT of the queue (the timeout handler removed them before
  // offering). Re-add them for the offered (tier, game) and inject the bot:
  // executeBotMatch joins the bot and runs the pairing + saga.
  const addResult = await deps.matchmaking.addPlayer(ws.address, offer.tier, offer.gameType);
  if (!addResult.success) {
    logger.warn('bot_consent:accept_requeue_failed', {
      playerId: ws.address,
      tierId: offer.tier,
      gameType: offer.gameType,
      errorCode: addResult.errorCode,
    });
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  await executeBotMatch(offer.tier, offer.gameType, deps as never);
}
