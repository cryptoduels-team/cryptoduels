/**
 * VRF callback double-check — FUND-SAFETY CRITICAL.
 *
 * Prevents duplicate duel resolution from concurrent VRF callbacks.
 * Two-phase pattern:
 *   1. Fast-path: quick Redis check without locks (skip if not pending).
 *   2. Authoritative: acquire player mutex (sorted addresses for deadlock
 *      prevention), re-fetch status, proceed only if still pending.
 *
 * Guarantees: exactly one resolveDuel per duelId. Second callback discarded
 * inside the mutex.
 *
 * @see concurrency-patterns SKILL.md §17d
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import type { PlayerMutex } from '../infra/player-mutex.js';

const VRF_PENDING_PREFIX = 'vrf:pending:';

/**
 * Process a VRF randomness callback with double-check guard.
 *
 * @returns true if processed, false if skipped (fast-path).
 */
export async function processVrfCallback(
  duelId: bigint,
  randomness: bigint,
  redis: Redis,
  playerMutex: PlayerMutex,
  resolveDuel: (duelId: string, randomness: bigint) => Promise<void>,
): Promise<boolean> {
  const duelIdStr = duelId.toString();

  // Fast-path: skip if not in VRF pending state (avoids lock contention).
  const vrfPending = await redis.get(`${VRF_PENDING_PREFIX}${duelIdStr}`);
  if (!vrfPending) {
    logger.debug('vrf:fast_path_skip', { duelId: duelIdStr });
    return false;
  }

  // Extract both player addresses from the stored value (format: addr1|addr2).
  const [player1, player2] = vrfPending.split('|').map(
    (a) => a.toLowerCase() as `0x${string}`,
  );

  // Sort addresses for consistent lock ordering (deadlock prevention).
  const [lockA, lockB] = player1 < player2 ? [player1, player2] : [player2, player1];

  try {
    await playerMutex.withLock(lockA, async () => {
      await playerMutex.withLock(lockB, async () => {
        // Re-check under mutex: another callback may have resolved first.
        const freshPending = await redis.get(`${VRF_PENDING_PREFIX}${duelIdStr}`);
        if (!freshPending) {
          logger.info('vrf:already_resolved', {
            action: 'vrf_duplicate_ignored',
            duelId: duelIdStr,
          });
          return;
        }

        // Both checks passed — proceed with resolution.
        logger.info('vrf:resolving', {
          duelId: duelIdStr,
          randomness: randomness.toString(),
        });

        await resolveDuel(duelIdStr, randomness);
      });
    });
  } catch (err) {
    logger.warn('vrf:lock_failed', {
      duelId: duelIdStr,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return true;
}