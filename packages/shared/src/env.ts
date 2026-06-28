/**
 * Environment variable validation — fail-fast at boot.
 *
 * Import and call `env` at process start. Any missing/invalid var
 * throws a ZodError and stops the process before handling traffic.
 *
 * @see .opencode/skills/data-validation-patterns/SKILL.md §14
 * @see .opencode/skills/zod-4/SKILL.md §Stringbool
 */

import { z } from 'zod';

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * Env-style boolean coercion — "true"/"1"/"yes" → true, "false"/"0"/"no" → false.
 * Zod 3 doesn't have `z.stringbool()` (that's Zod 4 top-level), so we
 * use a custom transform that avoids the `z.coerce.boolean()` footgun
 * where `"false"` → `true` (Boolean("false") === true).
 */
const envBool = () =>
  z
    .string()
    .transform((v) => {
      const lower = v.trim().toLowerCase();
      if (['true', '1', 'yes', 'y', 'on'].includes(lower)) return true;
      if (['false', '0', 'no', 'n', 'off', ''].includes(lower)) return false;
      throw new z.ZodError([
        { code: 'custom', message: `Invalid boolean env value: "${v}"`, path: [] },
      ]);
    });

// ── Schema ───────────────────────────────────────────────────────────

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1024).max(65535).default(8080),

  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  OPERATOR_PK: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, 'OPERATOR_PK must be 0x + 64 hex chars'),

  USDC_ADDRESS: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'USDC_ADDRESS must be 0x + 40 hex chars'),

  CONTRACT_ADDRESS: z
    .string()
    .regex(/^0x[0-9a-fA-F]{40}$/, 'CONTRACT_ADDRESS must be 0x + 40 hex chars'),

  REDIS_URL: z.string().url().default('redis://localhost:6379'),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

// ── Types ────────────────────────────────────────────────────────────

export type Env = z.infer<typeof EnvSchema>;

// ── Parse once at boot ───────────────────────────────────────────────

/**
 * Validate env vars at process start. Throws ZodError on invalid config
 * and stops the process before handling any traffic.
 *
 * Usage:
 *   import { env } from '@cryptoduels/shared/src/env';
 *   // env is typed and validated — access directly, never process.env
 */
export function parseEnv(raw: Record<string, unknown>): Env {
  return EnvSchema.parse(raw);
}
