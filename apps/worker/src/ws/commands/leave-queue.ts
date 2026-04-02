/**
 * Command: queue:leave — player leaves the matchmaking queue.
 */
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendMessage } from '../handlers.js';

export async function handleLeaveQueue(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  await deps.matchmaking.removePlayer(ws.address);
  sendMessage(ws, { type: 'queue:left' });
}
