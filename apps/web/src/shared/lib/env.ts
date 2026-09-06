/**
 * Environment configuration utilities.
 * Centralizes runtime mode detection and production safety guards.
 */

// @security NEXT_PUBLIC_MOCK_MODE controls whether mock data layers are active.
// In production deployments this MUST be set to 'false' (or omitted — default is false).
// Any mock file that calls assertMockMode() will throw at runtime if this guard fails,
// preventing stub data from leaking into production.
//
// Uses shared Zod schema for validated, type-safe env access.
import { webEnvSchema } from '@cryptoduels/shared/src/env/env-schema';

const parsed = webEnvSchema.safeParse(process.env);
export const IS_MOCK_MODE = parsed.success && parsed.data.NEXT_PUBLIC_MOCK_MODE;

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
