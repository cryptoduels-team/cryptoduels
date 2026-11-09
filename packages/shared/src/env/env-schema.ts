/**
 * Shared environment schema — Zod validation for web environment variables.
 * Web: import webEnvSchema and validate at server boot
 *
 * SECURITY: This schema NEVER runs in the browser (no CSP risk from
 * new Function). Web validates server-side only (NEXT_PUBLIC_* are bundled at build).
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Web environment schema (NEXT_PUBLIC_* — bundled at build time)
// ---------------------------------------------------------------------------

const webEnvSchema = z.object({
  // Network
  NEXT_PUBLIC_CHAIN_ID: z.coerce.number().int().default(2020),

  // Contract addresses
  NEXT_PUBLIC_USDC_ADDRESS: z.string().default(''),
  NEXT_PUBLIC_VAULT_ADDRESS: z.string().default(''),

  // RPC — C11: validate URL format to match worker's z.url() for RONIN_RPC_URL
  NEXT_PUBLIC_RPC_URL: z.url().default('http://localhost:8545'),
  NEXT_PUBLIC_RONIN_RPC_URL: z.url().default('https://api.roninchain.com/rpc'),
  NEXT_PUBLIC_SAIGON_RPC_URL: z.url().default('https://saigon-testnet.roninchain.com/rpc'),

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

  // Landing activity feed — server-only proxy target for /api/activity.
  // NOT NEXT_PUBLIC: never bundled to the browser; loadWebEnv()'s process.exit
  // guard keeps server env out of client components. Absent = feed disabled
  // (route fails closed with 503).
  WORKER_HTTP_URL: z.url().optional(),

  // Integration
  NEXT_PUBLIC_INTEGRATION_MODE: z.stringbool().default(false),
  NEXT_PUBLIC_E2E: z.stringbool().default(false),
  NEXT_PUBLIC_VERCEL_ENV: z.string().optional(),

  // C7: proxy.ts requires exactly '1' — express that contract in the schema
  // rather than accepting any string.
  ALLOW_INTEGRATION_MODE: z.literal('1').optional(),
});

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
    const issues = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    console.error(`[env] Validation failed:\n${issues}`);
    process.exit(1);
  }
  return result.data;
}

export { webEnvSchema };

export type WebEnv = z.infer<typeof webEnvSchema>;

/**
 * Load and validate web environment. Call server-side only (not in browser).
 * C8: Fails with a clear message if accidentally bundled for the client.
 */
export function loadWebEnv(
  source: Record<string, unknown> = process.env as Record<string, unknown>,
): WebEnv {
  // C8: Guard against client-side bundling. In a real browser, process is undefined;
  // in jsdom tests, process exists but process.exit is not a function.
  if (typeof process === 'undefined' || typeof process.exit !== 'function') {
    throw new Error(
      '[env] loadWebEnv() must not run in the browser. ' +
        'Client components should import typed constants from @/config/env instead.',
    );
  }
  return parseEnv(source, webEnvSchema);
}
