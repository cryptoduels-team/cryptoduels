/**
 * Shared environment schema — Zod validation for all env vars used by
 * worker and web apps. Single source of truth for var catalog, types,
 * defaults, and required/optional classification.
 *
 * Worker: import workerEnvSchema and compare against env-validator.ts
 * Web: import webEnvSchema and validate at server boot
 *
 * SECURITY: This schema NEVER runs in the browser (no CSP risk from
 * new Function). Worker uses zod/compile for JIT parsing at boot.
 * Web validates server-side only (NEXT_PUBLIC_* are bundled at build).
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Worker environment schema
// ---------------------------------------------------------------------------

const workerEnvSchema = z.object({
  // Server
  PORT: z.coerce.number().int().default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CHAIN_ID: z.coerce.number().int().default(202601),

  // Ronin RPC
  RONIN_RPC_URL: z.url(),
  RONIN_WS_URL: z.string().default(''),
  RONIN_WS_API_KEY: z.string().default(''),

  // Operator wallet — SENSITIVE
  OPERATOR_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),

  // Contract addresses
  VAULT_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  USDC_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  VRF_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/),

  // SIWE
  SIWE_DOMAINS: z.string().default('cryptoduels.gg,*.vercel.app'),
  SIWE_DOMAIN: z.string().optional(), // legacy alias for SIWE_DOMAINS
  SIWE_VERBOSE_AUTH_LOG: z.stringbool().default(false),

  // Waypoint
  WAYPOINT_CLIENT_ID: z.string().optional(),

  // Origins
  ALLOWED_ORIGINS: z
    .string()
    .default(
      'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
    ),

  // Limits
  DRAINING_SECONDS: z.coerce.number().int().default(30),
  MAX_QUEUE_WAIT_MS: z.coerce.number().int().default(60_000),
  MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).default(3),

  // Saga
  SAGA_TIMEOUT_MS: z.coerce.number().int().default(120_000),

  // Redis
  REDIS_URL: z.string().default(''),

  // Bot
  BOT_ENABLED: z.stringbool().default(false),
  BOT_PRIVATE_KEY: z.string().default(''),
  BOT_ADDRESS: z.string().default(''),
  BOT_MATCH_DELAY_MS: z.coerce.number().int().default(5000),

  // VRF
  TESTNET_VRF_ADDRESS: z.string().default(''),
  VRF_AUTO_FULFILL_QA: z.stringbool().default(false),
  VAULT_DEPLOY_BLOCK: z.coerce.number().int().default(0),
  VRF_TIMEOUT_MS: z.coerce.number().int().default(300_000),
  VRF_CHECK_INTERVAL_MS: z.coerce.number().int().default(60_000),

  // Event listener
  EVENTS_POLL_INTERVAL_MS: z.coerce.number().int().default(2000),
  RONIN_MAX_BLOCK_RANGE_PRE_L2: z.coerce.number().int().default(200),
  RONIN_MAX_BLOCK_RANGE_POST_L2: z.coerce.number().int().default(200),

  // Reaper
  REAPER_INTERVAL_MS: z.coerce.number().int().default(30_000),
  REAPER_INSTANT_TIMEOUT_MS: z.coerce.number().int().default(90_000),
  REAPER_SKILL_TIMEOUT_MS: z.coerce.number().int().default(150_000),
  REAPER_EMERGENCY_TIMEOUT_BLOCKS: z.coerce.number().int().default(300),
  REAPER_VRF_TIMEOUT_BLOCKS: z.coerce.number().int().default(20),

  // Trust proxy
  TRUST_PROXY: z.stringbool().default(false),
  TRUSTED_PROXY_CIDRS: z.string().default(''),

  // Chess
  CHESS_TIME_LIMIT_MS: z.coerce.number().int().default(60_000),
  CHESS_MAX_CONCURRENT_GAMES: z.coerce.number().int().default(100),
  CHESS_BOT_DELAY_MIN_MS: z.coerce.number().int().default(300),
  CHESS_BOT_DELAY_MAX_MS: z.coerce.number().int().default(800),
  CHESS_DISCONNECT_GRACE_MS: z.coerce.number().int().default(60_000),

  // Logging
  WORKER_LOG_LEVEL: z.string().default('info'),
  WORKER_LOG_FILE: z.string().optional(),

  // Metrics
  METRICS_TOKEN: z.string().optional(),

  // Load testing (QA only)
  RUN_LOAD: z.stringbool().default(false),
});

// ---------------------------------------------------------------------------
// Web environment schema (NEXT_PUBLIC_* — bundled at build time)
// ---------------------------------------------------------------------------

const webEnvSchema = z.object({
  // Network
  NEXT_PUBLIC_CHAIN_ID: z.coerce.number().int().default(2020),

  // Contract addresses
  NEXT_PUBLIC_USDC_ADDRESS: z.string().default(''),
  NEXT_PUBLIC_VAULT_ADDRESS: z.string().default(''),

  // RPC
  NEXT_PUBLIC_RPC_URL: z.string().default('http://localhost:8545'),
  NEXT_PUBLIC_RONIN_RPC_URL: z.string().default('https://api.roninchain.com/rpc'),
  NEXT_PUBLIC_SAIGON_RPC_URL: z
    .string()
    .default('https://saigon-testnet.roninchain.com/rpc'),

  // WebSocket
  NEXT_PUBLIC_WS_URL: z.string().default('wss://ws.cryptoduels.gg'),

  // Wallet
  NEXT_PUBLIC_WAYPOINT_CLIENT_ID: z.string().default(''),
  NEXT_PUBLIC_WC_PROJECT_ID: z.string().default(''),
  NEXT_PUBLIC_BOT_ADDRESS: z.string().default(''),

  // Feature flags
  NEXT_PUBLIC_FEATURE_FLAGS: z.string().default(''),

  // Mock mode
  NEXT_PUBLIC_MOCK_MODE: z.stringbool().default(false),

  // Agentation
  NEXT_PUBLIC_AGENTATION_ENDPOINT: z.string().optional(),

  // Site
  NEXT_PUBLIC_SITE_URL: z.string().default('https://cryptoduels.app'),

  // API
  NEXT_PUBLIC_API_URL: z.string().default(''),

  // Integration
  NEXT_PUBLIC_INTEGRATION_MODE: z.stringbool().default(false),
  NEXT_PUBLIC_E2E: z.stringbool().default(false),
  NEXT_PUBLIC_VERCEL_ENV: z.string().optional(),

  // Server-only
  ALLOW_INTEGRATION_MODE: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Combined schema
// ---------------------------------------------------------------------------

export const envSchema = z.object({
  ...workerEnvSchema.shape,
  ...webEnvSchema.shape,
});

export { workerEnvSchema, webEnvSchema };

export type WorkerEnv = z.infer<typeof workerEnvSchema>;
export type WebEnv = z.infer<typeof webEnvSchema>;
export type Env = z.infer<typeof envSchema>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Parse environment variables against a schema. Fails fast with legible
 * error output on invalid config.
 *
 * @param source - The env object to validate (defaults to process.env)
 * @param schema - The Zod schema to validate against
 * @returns Parsed and typed environment object
 */
export function parseEnv<T extends z.ZodType>(
  source: Record<string, unknown> = process.env as Record<string, unknown>,
  schema: T,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    console.error(`[env] Validation failed:\n${issues}`);
    process.exit(1);
  }
  return result.data;
}

/**
 * Load and validate worker environment at boot. Fails fast on invalid config.
 */
export function loadWorkerEnv(
  source: Record<string, unknown> = process.env as Record<string, unknown>,
): WorkerEnv {
  return parseEnv(source, workerEnvSchema);
}

/**
 * Load and validate web environment. Call server-side only (not in browser).
 */
export function loadWebEnv(
  source: Record<string, unknown> = process.env as Record<string, unknown>,
): WebEnv {
  return parseEnv(source, webEnvSchema);
}
