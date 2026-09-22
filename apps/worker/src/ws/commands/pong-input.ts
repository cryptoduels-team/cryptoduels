/**
 * Command: pong:paddle_input — client sends target paddle Y position.
 *
 * Server-authoritative: server clamps + interpolates + records to replay log.
 * Anti-cheat (sequence, gap tolerance, clamp) happens inside `handleInput`.
 *
 * @security Input touches `pongGameManager.handleInput` which drives the replay
 * log used to compute `replayHash`. Dropping silently on missing game is safe
 * (input becomes a no-op); the resign / forfeit paths control money settlement.
 */

import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

interface PongPaddlePayload {
  readonly duelId: string;
  readonly sequenceNumber: number;
  readonly paddleY: number;
}

export async function handlePongPaddleInput(
  ws: AuthenticatedWebSocket,
  payload: PongPaddlePayload,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  if (!deps.pongManager) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  const game = deps.pongManager.getGameByPlayer(ws.address);
  if (!game) {
    // Game already ended/removed — benign race (30 Hz inputs, fire-and-forget).
    logger.debug('pong:input_game_removed', {
      action: 'pong_input_game_removed',
      address: ws.address,
      duelId: payload.duelId,
    });
    return;
  }

  const slot: 1 | 2 = ws.address === game.state.p1Address ? 1 : 2;

  try {
    deps.pongManager.handleInput(
      ws.address,
      {
        playerSlot: slot,
        sequenceNumber: payload.sequenceNumber,
        paddleY: payload.paddleY,
        receivedAtNs: process.hrtime.bigint(),
      },
      ws,
    );
  } catch (err) {
    logger.warn('pong:input_failed', {
      action: 'pong_input_failed',
      address: ws.address,
      duelId: payload.duelId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
