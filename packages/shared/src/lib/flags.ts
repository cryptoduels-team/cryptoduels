/**
 * Feature flags — pure, deterministic evaluation shared by web and worker.
 *
 * WHY a home-grown core instead of `@vercel/flags`:
 *   the worker runs on Railway and cannot read Vercel Edge Config, so a
 *   Vercel-only flag system would split the decision across two services.
 *   This core is deterministic from a single env value, so the SAME flag
 *   resolves identically in the browser and in the worker without any shared
 *   runtime dependency. It is intentionally shaped so a thin OpenFeature
 *   provider can wrap it later if a remote-config backend is ever added.
 *
 * VALUE FORMAT (env var, e.g. `FLAG_ENGINE_DETECTION`):
 *   - `on` | `true`   → enabled for every subject
 *   - `off` | `false` → disabled for every subject (kill switch)
 *   - `<0-100>%`      → deterministic rollout to that share of subjects
 *   - unset/invalid   → the caller's fallback (fail closed by default)
 *
 * The `%` suffix is required on purpose: a bare `1` would be ambiguous between
 * "on" and "1%", and a money platform must never guess.
 *
 * @module lib/flags
 */

/** Resolved flag mode. `null` means the raw value was unset or invalid. */
export type FlagMode =
  | { readonly kind: 'static'; readonly enabled: boolean }
  | { readonly kind: 'rollout'; readonly percent: number };

/** Rollout is bucketed into 10 000 slots (0.01 % granularity). */
const ROLLOUT_SLOTS = 10_000;

/**
 * MurmurHash3 x86_32 (fixed seed).
 *
 * FNV-1a was tried first and rejected: it has weak avalanche on short or
 * prefix-shared inputs, so sequential subject ids clumped into the same rollout
 * bucket (a real bias, not a test artifact). MurmurHash3 spreads them.
 * Implemented inline (no dependency) and kept byte-for-byte stable: changing it
 * would re-bucket every subject mid-rollout.
 */
function stableHash32(input: string): number {
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let h1 = 0x9747b28c; // fixed seed — never change, it re-buckets subjects
  const len = input.length;

  let i = 0;
  while (i + 4 <= len) {
    let k1 =
      input.charCodeAt(i) |
      (input.charCodeAt(i + 1) << 8) |
      (input.charCodeAt(i + 2) << 16) |
      (input.charCodeAt(i + 3) << 24);
    i += 4;
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) | 0;
  }

  const remaining = len & 3;
  if (remaining > 0) {
    let tail = 0;
    if (remaining === 3) tail ^= input.charCodeAt(i + 2) << 16;
    if (remaining >= 2) tail ^= input.charCodeAt(i + 1) << 8;
    tail ^= input.charCodeAt(i);
    tail = Math.imul(tail, c1);
    tail = (tail << 15) | (tail >>> 17);
    tail = Math.imul(tail, c2);
    h1 ^= tail;
  }

  h1 ^= len;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;
  return h1 >>> 0;
}

/**
 * Deterministic bucket for a (flag, subject) pair, in `[0, ROLLOUT_SLOTS)`.
 *
 * The same pair always lands in the same bucket, everywhere, forever — that is
 * what makes a gradual rollout stable instead of flickering per request.
 */
export function bucketOf(flagKey: string, subjectId: string): number {
  return stableHash32(`${flagKey}\u0000${subjectId}`) % ROLLOUT_SLOTS;
}

/** Parse an env value into a flag mode, or `null` when unset/invalid. */
export function parseFlagMode(raw: string | undefined): FlagMode | null {
  if (raw === undefined) return null;
  const value = raw.trim().toLowerCase();
  if (value === '') return null;
  if (value === 'on' || value === 'true') return { kind: 'static', enabled: true };
  if (value === 'off' || value === 'false') return { kind: 'static', enabled: false };

  const percentMatch = /^(\d{1,3})%$/.exec(value);
  if (percentMatch) {
    const percent = Number(percentMatch[1]);
    if (percent >= 0 && percent <= 100) return { kind: 'rollout', percent };
  }
  return null;
}

/**
 * Evaluate a flag.
 *
 * Rollout requires a stable `subjectId` (e.g. the player address). Without one
 * the flag fails closed: a percentage that cannot be bucketed must not be
 * guessed, because the same subject would then flip on and off between calls.
 */
export function isFlagEnabled(params: {
  readonly raw: string | undefined;
  /**
   * Flag name. A plain string, deliberately: a typo compiles and the flag then
   * evaluates to its fallback — a configuration bug that shows up on first use,
   * not a runtime failure. A branded `FlagKey` would catch it at compile time,
   * and it is not here because this helper is shared: branding would change the
   * public signature for every consumer. Worth doing the day flag names stop
   * being free-form strings chosen by whoever adds one.
   */
  readonly flagKey: string;
  readonly subjectId?: string;
  readonly fallback?: boolean;
}): boolean {
  const mode = parseFlagMode(params.raw);
  if (mode === null) return params.fallback ?? false;
  if (mode.kind === 'static') return mode.enabled;
  if (params.subjectId === undefined || params.subjectId === '') return false;
  return bucketOf(params.flagKey, params.subjectId) < mode.percent * (ROLLOUT_SLOTS / 100);
}

/**
 * Parse a raw env value into a `{ key: value }` map.
 *
 * Format: `key1=value1,key2=value2` — comma-separated `key=value` pairs.
 * Trims each entry, ignores empty entries and entries without `=`, and keeps
 * the last duplicate key (last-write-wins).  Returns `{}` for undefined or
 * empty input.
 */
export function parseFlagsEnv(raw: string | undefined): Record<string, string> {
  if (raw === undefined || raw === '') return {};
  const result: Record<string, string> = {};
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (trimmed === '') continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (key === '') continue;
    result[key] = value;
  }
  return result;
}
