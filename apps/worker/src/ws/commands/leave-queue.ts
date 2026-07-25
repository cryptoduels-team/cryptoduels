/**
 * Command: queue:leave — player leaves the matchmaking queue.
 */

import { logger } from '../../logger.js';
import { cancelBotMatch } from '../../matchmaking/bot.js';
import { declineBotMatch } from '../../matchmaking/bot-consent.js';
import { cancelQueueTimeout } from '../../matchmaking/queue-timeout.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export async function handleLeaveQueue(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  // Property #8: if a bot offer is pending for this player, clear it before
  // the normal leave path runs. declineBotMatch is a no-op if no offer exists.
  declineBotMatch(ws.address);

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

  const leftPayload =
    queueInfo && removed ? { tier: queueInfo.tierId, gameType: queueInfo.gameType } : undefined;

  sendMessage(ws, {
    type: 'queue:left',
    ...(leftPayload ? { payload: leftPayload } : {}),
  });

  // Clear anti-spam cooldown so the player can rejoin immediately.
  // DEL on non-existent key is a no-op.
  if (deps.redis) {
    try {
      await (deps.redis as { del: (...args: unknown[]) => unknown }).del(
        `cryptoduels:mm:cooldown:${ws.address}`,
      );
    } catch (err) {
      logger.warn('cooldown_cleanup_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
