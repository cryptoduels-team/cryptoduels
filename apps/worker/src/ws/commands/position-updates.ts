/**
 * Position update helpers for matchmaking queue.
 *
 * Extracted from join-queue.ts to keep that file under the 400-line
 * AGENTS cap. Provides pushPositionToPlayer and pushPositionUpdatesToQueue.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { timeOp } from '../../infra/telemetry.js';
import { logger } from '../../logger.js';
import { QUEUE_KEY } from '../../matchmaking/redis-queue-keys.js';
import type { HandlerDeps } from '../types.js';

/**
 * Push current position to a single player via ZRANK.
 */
export async function pushPositionToPlayer(
  address: string | undefined,
  tierId: number,
  gameType: GameType | undefined,
  deps: HandlerDeps,
): Promise<void> {
  if (!deps.redis || !address) return;
  try {
    const rank = await (
      deps.redis as {
        zrank: (key: string, member: string) => Promise<number | null>;
      }
    ).zrank(QUEUE_KEY(tierId, gameType), address);
    if (rank === null) return;
    const message: ServerMessage = {
      type: 'queue:position_update',
      payload: { position: rank + 1 },
    };
    deps.sessions.notifyPlayer(address as `0x${string}`, message);
  } catch (err) {
    logger.error('matchmaking:position_push_error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Push current position to all players in the queue.
 * Called after a match is found so remaining players see updated ordering.
 */
export async function pushPositionUpdatesToQueue(
  tierId: number,
  gameType: GameType | undefined,
  deps: HandlerDeps,
): Promise<void> {
  if (!deps.redis) return;
  try {
    const players = await timeOp(
      'queue.position_push',
      () =>
        (
          deps.redis as unknown as {
            zrange: (key: string, start: number, end: number) => Promise<string[]>;
          }
        ).zrange(QUEUE_KEY(tierId, gameType), 0, -1),
      { tierId },
    );
    if (players.length === 0) return;
    for (const addr of players) {
      try {
        const rank = await (
          deps.redis as {
            zrank: (key: string, member: string) => Promise<number | null>;
          }
        ).zrank(QUEUE_KEY(tierId, gameType), addr);
        if (rank !== null) {
          deps.sessions.notifyPlayer(addr as `0x${string}`, {
            type: 'queue:position_update' as const,
            payload: { position: rank + 1 },
          });
        }
      } catch (err) {
        // Individual position push failure — continue with remaining players.
        logger.error('matchmaking:position_push_error', {
          error: err instanceof Error ? err.message : String(err),
          addr,
        });
      }
    }
  } catch (err) {
    // ZRANGE failed — no position push, continue without blocking match flow.
    logger.error('matchmaking:position_push_queue_error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
