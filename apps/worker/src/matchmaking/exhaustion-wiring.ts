/**
 * Exhaustion handler for the max-wait timers — senior-gate B1 fix
 * (enterprise-review #1752), its own module to keep bootstrap.ts under the
 * 400-line cap.
 *
 * When a queue-timeout callback rejects on all re-arms (Redis flap spanning
 * MAX_REARM_RETRIES full maxQueueWaitMs windows), the timer is gone and
 * nothing else would re-notify the player: in-memory timers are per-process.
 * The handler is the last resort: remove the player and tell them, so the
 * searching UI ends with a visible exit instead of a dead wall.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { SessionManager } from '../ws/sessions.js';
import { setExhaustionHandler } from './queue-timeout.js';

export function wireExhaustionHandler(
  matchmaking: IMatchmakingQueue,
  sessions: SessionManager,
): void {
  setExhaustionHandler(async (address) => {
    try {
      // Bail on a matched/left player: the timeout callback itself no-ops on a
      // missing queue entry, so remove+notify only fires for a stranded one.
      if (!(await matchmaking.isInQueue(address as `0x${string}`))) return;
      await matchmaking.removePlayer(address as `0x${string}`);
      const message = {
        type: 'queue:timeout',
        payload: { tier: 0, gameType: undefined },
      } as ServerMessage;
      sessions.notifyPlayer(address as `0x${string}`, message);
    } catch (err) {
      logger.error('queue_timeout:exhaustion_handler_error', {
        address,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
