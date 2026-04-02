/**
 * Query: queue:stats — returns current matchmaking stats for a tier/gameType.
 *
 * This is a read-only operation (CQRS query) — no state mutation.
 * Used by the frontend to show queue depth and estimated wait time.
 */
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage } from '../handlers.js';

export async function handleQueueStats(
  ws: AuthenticatedWebSocket,
  payload: { tier: number; gameType: GameType },
  deps: HandlerDeps,
): Promise<void> {
  const depth = await deps.matchmaking.queueDepth(payload.tier, payload.gameType);
  const totalWaiting = await deps.matchmaking.getTotalWaiting();

  sendMessage(ws, {
    type: 'matchmaking:stats',
    payload: {
      tier: payload.tier,
      gameType: payload.gameType,
      queueDepth: depth,
      totalWaiting,
      totalInDuel: await deps.matchmaking.getTotalInDuel(),
      online: deps.sessions.onlineCount,
    },
  });
}
