/**
 * Web feature flags — parse the raw env var and expose a keyed helper.
 *
 * The raw value comes from NEXT_PUBLIC_FEATURE_FLAGS via env.ts so that the
 * same env var can be wired in the worker later without duplication.
 */

import { isFlagEnabled, parseFlagsEnv } from '@cryptoduels/shared/lib/flags';
import { FEATURE_FLAGS } from './env';

/** Parsed `{ key: value }` map from the raw env var. */
const FLAGS = parseFlagsEnv(FEATURE_FLAGS);

/**
 * Evaluate a feature flag for web use.
 *
 * Default fallback is `false` — unknown flags are off until explicitly enabled.
 * The `activity-feed` flag uses `true` as its fallback so the feed renders
 * unchanged when the env var is absent (default-on gate).
 */
export function isWebFlagEnabled(key: string, subjectId?: string, fallback = false): boolean {
  return isFlagEnabled({ raw: FLAGS[key], flagKey: key, subjectId, fallback });
}
