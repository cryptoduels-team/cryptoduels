/**
 * Command: queue:bot_accepted — constitution #8 consent decision (T2).
 *
 * The client accepted a `queue:bot_offered` proposal. The offer is single-use:
 * consumeBotOffer returns the offered (tier, gameType) exactly once, or null
 * when there is no live offer (already consumed, expired, or never offered).
 * A null here is an error (BOT_NO_PENDING_OFFER), NOT an injection — the bot
 * must never pair on an unverifiable consent.
 */

import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import { logger } from '../../logger.js';
import { executeBotMatch } from '../../matchmaking/bot.js';
import { consumeBotOffer } from '../../matchmaking/bot-offer.js';
import type { BotMatchDeps } from '../../matchmaking/bot-queue-handler.js';
import { sendError } from '../send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from '../types.js';

/**
 * S5a (bot-consent-settlement-fix): explicit, typed adapter — the fields
 * executeBotMatch and its saga (buildBotSagaDeps) actually read. The old
 * `deps as never` erased the HandlerDeps/BotMatchDeps check entirely, so a
 * wiring drift (a renamed field, a missed dep) type-checked silently.
 */
function toBotMatchDeps(deps: HandlerDeps): BotMatchDeps {
  return {
    matchmaking: deps.matchmaking,
    duelCreator: deps.duelCreator,
    sessions: deps.sessions,
    publicClient: deps.publicClient,
    config: deps.config,
    bus: deps.bus,
    onChainQueueEntry: deps.onChainQueueEntry,
    botWalletClient: deps.botWalletClient,
  };
}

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

  // S5b (bot-consent-settlement-fix): the accept path does real on-chain work
  // (B1 entry tx, balance/inDuel reads) after the consent was consumed — an
  // unbounded await let one slow RPC hold the WS message loop. The client's
  // budget is CLIENT_REQUEST_TIMEOUT_MS (10s); the cap lives server-side too,
  // mirroring join-queue's 3s balance-read cap. A timeout logs and returns —
  // the human is re-queued by the H1 timer compensation on the next fire.
  try {
    await withAbortTimeout(
      executeBotMatch(offer.tier, offer.gameType, toBotMatchDeps(deps)),
      deps.config.maxQueueWaitMs,
    );
  } catch (err) {
    logger.error('bot_consent:accept_timeout', {
      playerId: ws.address,
      tierId: offer.tier,
      gameType: offer.gameType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
