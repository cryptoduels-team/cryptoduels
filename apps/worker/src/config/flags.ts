/**
 * Worker feature flags — read from the parsed config map.
 *
 * The map comes from the FEATURE_FLAGS env var (parsed by `parseFlagsEnv`)
 * and is injected via `Config.featureFlags`.  When the map is absent the flag
 * helper returns the caller's fallback (default: `false`).
 */

import { isFlagEnabled } from '@cryptoduels/shared/lib/flags';
import { setActivityFeedEnabled } from '../infra/activity-feed.js';
import type { Config } from './env-validator.js';

/**
 * Evaluate a feature flag using the worker's parsed config map.
 *
 * @param config  - The worker config (contains `featureFlags`).
 * @param key     - Flag name (must match exactly).
 * @param subjectId - Optional deterministic subject for rollouts.
 * @param fallback - Default when the flag is absent (default: `false`).
 */
export function isWorkerFlagEnabled(
  config: Config,
  key: string,
  subjectId?: string,
  fallback = false,
): boolean {
  const raw = config.featureFlags?.[key];
  return isFlagEnabled({ raw, flagKey: key, subjectId, fallback });
}

/**
 * Apply startup flags to the subsystems that cannot read config directly.
 *
 * Called once from `bootstrap` so the duel-resolution path never has to read
 * the flag map: the feed producer just asks its module-level gate.
 */
export function applyWorkerFlags(config: Config): void {
  setActivityFeedEnabled(isWorkerFlagEnabled(config, 'activity-feed', undefined, true));
}
