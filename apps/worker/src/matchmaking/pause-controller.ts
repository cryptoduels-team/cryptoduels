/**
 * Matchmaking Pause Controller — global pause mechanism for the queue.
 *
 * When paused, JOIN_QUEUE returns SERVICE_TEMPORARILY_UNAVAILABLE.
 * LEAVE_QUEUE is always allowed (even when paused).
 *
 * Uses a Set<PauseReason> to support multiple independent pause reasons.
 * Only resumes when ALL reasons are cleared.
 */

import type { PauseReason } from '@cryptoduels/shared/src/types/watchdog.js';
import { logger } from '../logger.js';

export class MatchmakingPauseController {
  private readonly reasons = new Set<PauseReason>();

  /** Pause matchmaking for a given reason. Idempotent. */
  pause(reason: PauseReason): void {
    if (this.reasons.has(reason)) return; // already paused for this reason
    this.reasons.add(reason);
    logger.warn('matchmaking:paused', { reason, activeReasons: Array.from(this.reasons) });
  }

  /** Resume matchmaking for a given reason. Only fully resumes when ALL reasons clear. */
  resume(reason: PauseReason): void {
    if (!this.reasons.has(reason)) return; // not paused for this reason
    this.reasons.delete(reason);
    if (this.reasons.size === 0) {
      logger.info('matchmaking:resumed');
    } else {
      logger.info('matchmaking:partial_resume', {
        cleared: reason,
        remainingReasons: Array.from(this.reasons),
      });
    }
  }

  /** Whether matchmaking is currently paused */
  isPaused(): boolean {
    return this.reasons.size > 0;
  }

  /** The first active pause reason, or null */
  getReason(): PauseReason | null {
    if (this.reasons.size === 0) return null;
    return this.reasons.values().next().value as PauseReason;
  }

  /** All active pause reasons */
  getActiveReasons(): PauseReason[] {
    return Array.from(this.reasons);
  }
}
