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
 *
 * That default-on is a deliberate exception, not the pattern: the feed is a
 * marketing surface — no funds, no game logic, nothing a player can lose — so
 * failing open costs nothing, while a landing page that silently loses its
 * social proof because an env var was missing costs attention. Anything
 * money-adjacent must default OFF (see the worker's engine-detection flags,
 * which fail safe to shadow mode on any unrecognised value).
 *
 * A percentage value (`50%`) needs a stable `subjectId`. The landing renders
 * with no player identity, so a `%` flag evaluated here fails closed and the
 * gate disappears — use `on`/`off` for web-wide gates, and pass the connected
 * wallet as `subjectId` when a real rollout is wanted.
 */
export function isWebFlagEnabled(key: string, subjectId?: string, fallback = false): boolean {
  return isFlagEnabled({ raw: FLAGS[key], flagKey: key, subjectId, fallback });
}
