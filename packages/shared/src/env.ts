/**
 * Environment variable validation — fail-fast at boot.
 *
 * Import and call `parseEnv` at process start. Any missing/invalid var
 * throws a ZodError and stops the process before handling traffic.
 *
 * Uses `z.stringbool()` (Zod 4) for boolean env vars — avoids the
 * `z.coerce.boolean()` footgun where `"false"` → `true`.
 *
 * @see .opencode/skills/data-validation-patterns/SKILL.md §14
 * @see .opencode/skills/zod-4/SKILL.md §Stringbool
 */

import { z } from 'zod'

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
})

// ── Types ────────────────────────────────────────────────────────────

export type Env = z.infer<typeof EnvSchema>

// ── Parse once at boot ───────────────────────────────────────────────

/**
 * Validate env vars at process start. Throws ZodError on invalid config
 * and stops the process before handling any traffic.
 *
 * Usage:
 *   import { parseEnv } from '@cryptoduels/shared/src/env';
 *   const env = parseEnv(process.env);
 */
export function parseEnv(raw: Record<string, unknown>): Env {
  return EnvSchema.parse(raw)
}
