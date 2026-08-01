/**
 * Waiting time helpers — deterministic estimates for queue position.
 *
 * Calculates how long a player is expected to wait before being matched:
 *   waitingTimeMs = floor(pos / 2) * tierTimeoutMs
 *
 * Position 1: 0ms (already at front, 0 pairs ahead)
 * Position 2: 1 pair ahead → tierTimeoutMs
 * Position 3: 1 pair ahead → tierTimeoutMs
 * Position 4: 2 pairs ahead → 2 × tierTimeoutMs
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import { getQueueTimeout } from './queue-timeout.js';
import { logger } from '../logger.js';

/** Maximum integer for safe waiting time (prevents overflow in display). */
const MAX_WAIT_MS = 86_400_000; // 24 hours

/**
 * Calculate expected waiting time in milliseconds for a player at position
 * `pos` (1-based) in a queue of the given `tierId`.
 *
 * Formula: floor(pos / 2) * tierTimeoutMs
 * This represents the number of pairs ahead of the player.
 */
export function calculateWaitingTimeMs(pos: number, tierId: number): number {
  const pairsAhead = Math.floor(pos / 2);
  const tierUsdc = tierIdToTierUsdc(tierId);
  const timeoutMs = getQueueTimeout(tierUsdc) * 1000;
  return Math.min(pairsAhead * timeoutMs, MAX_WAIT_MS);
}

/** Map tierId (1-6) to tierUsdc for timeout lookup, derived from shared TIERS. */
function tierIdToTierUsdc(tierId: number): number {
  const tier = TIERS.find((t) => t.id === tierId);
  // Fail closed: unknown tier maps to T1 (shortest timeout) rather than
  // silently extending wait times.
  if (!tier) {
    logger.warn('waiting-time-unknown-tier', { tierId });
    return 1;
  }
  return Number(tier.entryAmount / 1_000000n);
}

/**
 * Format waiting time milliseconds into a human-readable string.
 *
 * Rules:
 *   - < 60_000ms → "{seconds}s"
 *   - < 3_600_000ms → "{minutes}min" (truncated, no rounding)
 *   - >= 3_600_000ms → "{hours}h"
 */
export function formatWaitingTime(ms: number): string {
  if (ms < 60_000) {
    return `${Math.floor(ms / 1_000)}s`;
  }
  if (ms < 3_600_000) {
    return `${Math.floor(ms / 60_000)}min`;
  }
  return `${Math.floor(ms / 3_600_000)}h`;
}
