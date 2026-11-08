/**
 * Environment configuration utilities.
 * Centralizes runtime mode detection and production safety guards.
 */

// @security NEXT_PUBLIC_MOCK_MODE controls whether mock data layers are active.
// In production deployments this MUST be set to 'false' (or omitted — default is false).
// Any mock file that calls assertMockMode() will throw at runtime if this guard fails,
// preventing stub data from leaking into production.
//
// Parsed here WITHOUT zod on purpose: this module is imported by client components,
// and importing zod to read one boolean put zod's ~30 KB in the first-load bundle of
// every route, including the static legal pages. The accepted values are a verbatim
// subset of `webEnvSchema.shape.NEXT_PUBLIC_MOCK_MODE` (`z.stringbool()` in zod 4),
// pinned against the real schema by `env.test.ts` so the two cannot drift.
//
// Fault-isolated: reads ONLY NEXT_PUBLIC_MOCK_MODE — a failure in any other web var
// must not silently disable mock mode (review finding R3-001). The central `webEnv`
// object runs full parseEnv (process.exit) at import time, which client-side modules
// cannot use (see apps/web/src/config/env.ts for the full rationale).

/** `z.stringbool()` truthy set, case-insensitive. Everything else is false. */
const MOCK_MODE_TRUE = new Set(['true', '1', 'yes', 'on', 'y', 'enabled']);

/**
 * Parse a mock-mode env string with the same acceptance set as
 * `z.stringbool().default(false)`.
 *
 * Trimmed first because `vercel env add` injects trailing newlines, so 'true\n'
 * would otherwise silently parse as false (C2 fix).
 */
export function parseMockMode(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  return value !== undefined && MOCK_MODE_TRUE.has(value);
}

export const IS_MOCK_MODE = parseMockMode(process.env.NEXT_PUBLIC_MOCK_MODE);

/**
 * @security Assert that mock code is not executing in production mode.
 *
 * Call this at module scope in every file that exports mock data or stubs.
 * In production builds (NEXT_PUBLIC_MOCK_MODE !== 'true') this throws immediately,
 * ensuring mock imports are caught at startup — not buried in runtime paths.
 *
 * @param context - Human-readable label identifying the calling module.
 */
export function assertMockMode(context: string): void {
  if (!IS_MOCK_MODE) {
    throw new Error(
      `[SECURITY] Mock code executed outside mock mode: ${context}. ` +
        'Set NEXT_PUBLIC_MOCK_MODE=true in .env.local, or remove mock imports from production code paths.',
    );
  }
}
