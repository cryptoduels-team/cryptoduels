/**
 * Command: queue:bot_accepted — constitution #8 consent decision (T2).
 *
 * The client accepted a `queue:bot_offered` proposal. The offer is single-use:
 * consumeBotOffer returns the offered (tier, gameType) exactly once, or null
 * when there is no live offer (already consumed, expired, or never offered).
 * A null here is an error (BOT_NO_PENDING_OFFER), NOT an injection — the bot
 * must never pair on an unverifiable consent.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import { logger } from '../../logger.js';
import { executeBotMatch } from '../../matchmaking/bot.js';
import { consumeBotOffer, offerBot } from '../../matchmaking/bot-offer.js';
import type { BotMatchDeps } from '../../matchmaking/bot-queue-handler.js';
import { isBotDisabledByRecovery } from '../../matchmaking/bot-recovery.js';
import { restartQueueTimeout } from '../../matchmaking/queue-timeout.js';
import { sendError, sendMessage } from '../send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from '../types.js';

/** Accept-flow on-chain budget (R2 M3): just past the client's 10s request
 * budget so a late success can still land; see the call-site rationale. */
const BOT_ACCEPT_ONCHAIN_BUDGET_MS = 12_000;

/**
 * S5a (bot-consent-settlement-fix): explicit, typed adapter — the fields
 * executeBotMatch and its saga (buildBotSagaDeps) actually read. The old
 * `deps as never` erased the HandlerDeps/BotMatchDeps check entirely, so a
 * wiring drift (a renamed field, a missed dep) type-checked silently.
 * onChainDuelCheck intentionally omitted — HandlerDeps has no seam; the saga
 * wires the production vault.inDuel read (buildBotSagaDeps fallback).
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

  // R2 BLOCKER-2 fix (enterprise-review #1752): echo the re-queue to the
  // client and RE-ARM the liveness timer. Without the echo the client stays
  // in 'idle' (the original timeout handler sent queue:timeout) and the
  // reducer drops the arriving match:commit_required — the consented bot
  // duel never starts and the pending sweeper cycles the pair silently.
  // Without the timer, every executeBotMatch failure path strands the human
  // in a queue with no exit (the H3 finding; the instant bucket is never
  // swept by the background tick — the timer callback is the only exit).
  // Same contract as the join path: removePlayer → queue:timeout → bot offer
  // (gated on bot availability).
  sendMessage(ws, {
    type: 'queue:joined',
    payload: {
      tier: offer.tier,
      position: addResult.position ?? 1,
      gameType: offer.gameType,
    },
  } as ServerMessage);
  const playerAddress = ws.address;
  restartQueueTimeout(
    playerAddress,
    async () => {
      const info = await deps.matchmaking.getPlayerQueueInfo(playerAddress);
      if (!info) return; // matched or left while pairing ran — no-op
      await deps.matchmaking.removePlayer(playerAddress);
      sendMessage(ws, {
        type: 'queue:timeout',
        payload: { tier: info.tierId, gameType: info.gameType },
      });
      const botAvailable = deps.config.botEnabled && !isBotDisabledByRecovery();
      if (!botAvailable) return;
      const offerMessage = offerBot(playerAddress, info.tierId, info.gameType);
      sendMessage(ws, offerMessage);
    },
    deps.config.maxQueueWaitMs,
  );

  // S5b (bot-consent-settlement-fix, R2 M3-correction from enterprise-review
  // #1752): the on-chain work after the consent must not hold the WS message
  // loop unbounded. The budget is the ACCEPT-FLOW cap (12s, just past the
  // client's 10s request budget so a late success can still land), NOT
  // maxQueueWaitMs (that is the liveness timer budget — reusing it coupled two
  // unrelated constants). The bound is UI-response only: the signal does not
  // thread into viem, so a timed-out executeBotMatch keeps running detached.
  // That is safe by construction — the B1 pre-flight is idempotent (a live
  // matching entry passes without a second tx) and the pending sweeper
  // restores the pair if nobody commits.
  try {
    await withAbortTimeout(
      executeBotMatch(offer.tier, offer.gameType, toBotMatchDeps(deps)),
      BOT_ACCEPT_ONCHAIN_BUDGET_MS,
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
