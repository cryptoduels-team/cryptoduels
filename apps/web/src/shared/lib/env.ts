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
import { webEnvSchema } from '@cryptoduels/shared/env/env-schema';
import { z } from 'zod';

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

// ---------------------------------------------------------------------------
// Worker gateway env vars — optional, server-side only
// ---------------------------------------------------------------------------

/** Worker internal rate-limit gateway URL (e.g. http://localhost:9000). */
const parsedWorkerUrl = z.string().url().optional().safeParse(process.env.WORKER_INTERNAL_URL);
export const WORKER_INTERNAL_URL = parsedWorkerUrl.success ? parsedWorkerUrl.data : undefined;

/** HMAC secret for the worker rate-limit gateway. */
const parsedSecret = z.string().optional().safeParse(process.env.INTERNAL_RATE_LIMIT_SECRET);
export const INTERNAL_RATE_LIMIT_SECRET = parsedSecret.success ? parsedSecret.data : undefined;
