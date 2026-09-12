/**
 * Environment configuration utilities.
 * Centralizes runtime mode detection and production safety guards.
 */

// @security NEXT_PUBLIC_MOCK_MODE controls whether mock data layers are active.
// In production deployments this MUST be set to 'false' (or omitted — default is false).
// Any mock file that calls assertMockMode() will throw at runtime if this guard fails,
// preventing stub data from leaking into production.
//
// Uses shared Zod schema for validated, type-safe env access. Fault-isolated:
// parses ONLY NEXT_PUBLIC_MOCK_MODE — a failure in any other web var must not
// silently disable mock mode (review finding R3-001). The central `webEnv`
// object runs full parseEnv (process.exit) at import time, which client-side
// modules cannot use (see apps/web/src/config/env.ts for the full rationale).
import { webEnvSchema } from '@cryptoduels/shared/src/env/env-schema';

// z.stringbool() does NOT trim — Vercel injects trailing newlines via `vercel env add`,
// so 'true\n' would silently parse as false. Trim before validation (C2 fix).
const parsedMock = webEnvSchema.shape.NEXT_PUBLIC_MOCK_MODE.safeParse(
  process.env.NEXT_PUBLIC_MOCK_MODE?.trim(),
);
export const IS_MOCK_MODE = parsedMock.success && parsedMock.data;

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
