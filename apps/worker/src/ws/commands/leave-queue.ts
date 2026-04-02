/**
 * Command: queue:leave — player leaves the matchmaking queue.
 */
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage } from '../handlers.js';
import { logger } from '../../logger.js';

export async function handleLeaveQueue(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  const removed = await deps.matchmaking.removePlayer(ws.address);
  if (!removed) {
    logger.debug('queue:leave_not_in_queue', { address: ws.address });
  }
  sendMessage(ws, { type: 'queue:left' });
}
