/**
 * Command: queue:leave — player leaves the matchmaking queue.
 */
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage } from '../handlers.js';
import { cancelBotMatch } from '../../matchmaking/bot.js';
import { cancelQueueTimeout } from '../../matchmaking/queue-timeout.js';
import { logger } from '../../logger.js';

export async function handleLeaveQueue(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  // Look up queue info BEFORE removal so we can cancel the bot timer
  const queueInfo = await deps.matchmaking.getPlayerQueueInfo(ws.address);

  cancelQueueTimeout(ws.address);
  const removed = await deps.matchmaking.removePlayer(ws.address);
  if (!removed) {
    logger.debug('queue:leave_not_in_queue', { address: ws.address });
  } else if (queueInfo) {
    // Cancel any pending bot timer for this queue — prevents stale timers
    // that block future bot scheduling when the player re-joins
    cancelBotMatch(queueInfo.tierId, queueInfo.gameType);

    // Emit MatchmakingUpdated so lobby clients update queue depth
    deps.bus?.emit('MatchmakingUpdated', {
      tierId: queueInfo.tierId,
      gameType: queueInfo.gameType,
      queueDepth: await deps.matchmaking.queueDepth(queueInfo.tierId, queueInfo.gameType),
    });
  }

  const leftPayload = queueInfo && removed
    ? { tier: queueInfo.tierId, gameType: queueInfo.gameType }
    : undefined;

  sendMessage(ws, {
    type: 'queue:left',
    ...(leftPayload ? { payload: leftPayload } : {}),
  });
}
