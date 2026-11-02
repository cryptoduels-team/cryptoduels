/**
 * Grace period payload + parsing for the matchmaking queue.
 *
 * Split from `redis-queue.ts` (engram tech-debt/worker/redis-queue-file-size):
 * the grace period exists so a disconnected player keeps their FIFO position
 * for `GRACE_PERIOD_SECONDS` and is restored on reconnect when the tier +
 * gameType match. The data shape lives at the Redis boundary, so its
 * validation and parsing live next to that boundary, not inside the
 * orchestrator class.
 */

import { logger } from '../../logger.js';

/** Grace period data stored as JSON string with TTL. */
export interface GraceData {
  readonly tierId: number;
  /** Stored as number for concrete games, `null` for the instant bucket (engram #1681). */
  readonly gameType: number | null;
  readonly joinedAt: number;
}

/**
 * Parse grace period JSON safely. Returns null on invalid data.
 *
 * Validates the shape defensively: any drift between the writer and the
 * reader of the grace blob (e.g., a producer that started writing a new
 * field) must NOT crash the consumer — we log and return null so
 * `addPlayer` falls back to a fresh joinedAt.
 */
export function parseGraceData(raw: string, address: string): GraceData | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      typeof (parsed as Record<string, unknown>).tierId === 'number' &&
      typeof (parsed as Record<string, unknown>).joinedAt === 'number'
    ) {
      const gt = (parsed as Record<string, unknown>).gameType;
      if (typeof gt === 'number' || gt === null) {
        return parsed as GraceData;
      }
    }
    logger.error('mm:grace_invalid_shape', { address, raw: raw.slice(0, 200) });
  } catch {
    logger.error('mm:grace_parse_error', { address, raw: raw.slice(0, 200) });
  }
  return null;
}
