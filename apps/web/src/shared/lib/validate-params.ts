import { getGame } from '@/games/registry';

/** Maximum valid tier ID (tiers are 0-indexed, 6 tiers total: 0–5). */
const MAX_TIER_ID = 5;

/**
 * Validate a raw URL `game` param against the plugin registry.
 *
 * @returns The parsed integer gameId if valid and registered, otherwise null.
 */
export function validateGameId(raw: string | null): number | null {
  if (raw === null) return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0) return null;
  if (!getGame(id)) return null;
  return id;
}

/**
 * Validate a raw URL `tier` param against the known tier range.
 *
 * @returns The parsed integer tierId if within [0, MAX_TIER_ID], otherwise null.
 */
export function validateTierId(raw: string | null): number | null {
  if (raw === null) return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0 || id > MAX_TIER_ID) return null;
  return id;
}
