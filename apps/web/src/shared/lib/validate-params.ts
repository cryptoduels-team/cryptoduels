import { getGame } from '@/games/registry';

/** Minimum valid tier ID (tiers are 1-indexed, matching packages/shared/src/constants/tiers.ts). */
const MIN_TIER_ID = 1;
/** Maximum valid tier ID (6 tiers total: 1–6). */
const MAX_TIER_ID = 6;

/**
 * Validate a raw URL `game` param against the plugin registry.
 *
 * @returns The parsed integer gameId if valid and registered, otherwise null.
 */
export function validateGameId(raw: string | null): number | null {
  if (raw === null || raw === '') return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0) return null;
  if (!getGame(id)) return null;
  return id;
}

/**
 * Validate a raw URL `duelId` param (must be a positive integer string).
 *
 * @returns The raw string if valid (positive integer), otherwise null.
 */
export function validateDuelId(raw: string | null): string | null {
  if (raw === null) return null;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return raw;
}

/**
 * Validate a raw URL `tier` param against the known tier range.
 *
 * @returns The parsed integer tierId if within [MIN_TIER_ID, MAX_TIER_ID], otherwise null.
 */
export function validateTierId(raw: string | null): number | null {
  if (raw === null) return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < MIN_TIER_ID || id > MAX_TIER_ID) return null;
  return id;
}
