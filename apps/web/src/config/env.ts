import { parseBooleanEnv } from '@/shared/lib/env';

/**
 * Client-safe web environment.
 *
 * Server code imports the validated `webEnv` from '@/config/env.server' — this
 * module deliberately does not. Several 'use client' components reach it through
 * src/contracts/addresses.ts, and the shared loadWebEnv() refuses to run where
 * there is no process.exit (the browser), so deriving these constants from it
 * made the module unusable exactly where its documentation said it was safe.
 * The throw was swallowed by the error boundary, which is why the wallet, lobby
 * and matchmaking pages rendered "Algo salió mal" with an HTTP 200.
 *
 * WHY NO ZOD HERE (2026-11): this module used to run `parseEnv(webEnvSchema)` at
 * module scope, which put zod's ~35 KB in the first-load JavaScript of every
 * route that imports contracts/addresses.ts — for eighteen values that Next
 * inlines at build time. Validation now happens where the values are produced:
 * `env.server.ts` runs `loadWebEnv()` with the full schema on the server, and
 * `packages/shared/env/env-schema.ts` remains the single source of truth for the
 * defaults and the types. This module reads the same values with the same
 * defaults and keeps only the checks that used to *fail* here (chain id must be
 * an integer, RPC endpoints must be URLs), so a misconfigured build still breaks
 * loudly instead of producing NaN or a dead endpoint inside viem.
 *
 * `env.parity.test.ts` pins every constant against `webEnvSchema` for a matrix of
 * configurations: if a default changes in the schema and not here, that test
 * fails. It also pins the two deliberate divergences (an unrecognised boolean and
 * a trailing newline), both of which the schema rejects outright — and a rejected
 * schema in a browser means calling a process.exit that does not exist.
 *
 * Next.js inlines NEXT_PUBLIC_* into a client bundle only for literal member
 * accesses, so every value is read literally below.
 */

/** `z.string().default(x)` — absent means the default; an empty string is a value. */
function text(raw: string | undefined, fallback: string): string {
  return raw === undefined ? fallback : raw;
}

/** `z.url().default(x)` — same rejection as before, with a message that names the variable. */
function url(raw: string | undefined, fallback: string, name: string): string {
  const value = raw === undefined ? fallback : raw;
  try {
    new URL(value);
  } catch {
    throw new Error(`[env] ${name} must be an absolute URL (got "${value}")`);
  }
  return value;
}

/** `z.coerce.number().int().default(x)` — coerced like zod, refused like zod. */
function integer(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new Error(`[env] ${name} must be an integer (got "${raw}")`);
  }
  return value;
}

export const CHAIN_ID = integer(process.env.NEXT_PUBLIC_CHAIN_ID, 2020, 'NEXT_PUBLIC_CHAIN_ID');
export const USDC_ADDRESS = text(process.env.NEXT_PUBLIC_USDC_ADDRESS, '');
export const VAULT_ADDRESS = text(process.env.NEXT_PUBLIC_VAULT_ADDRESS, '');
export const RPC_URL = url(
  process.env.NEXT_PUBLIC_RPC_URL,
  'http://localhost:8545',
  'NEXT_PUBLIC_RPC_URL',
);
export const RONIN_RPC_URL = url(
  process.env.NEXT_PUBLIC_RONIN_RPC_URL,
  'https://api.roninchain.com/rpc',
  'NEXT_PUBLIC_RONIN_RPC_URL',
);
export const SAIGON_RPC_URL = url(
  process.env.NEXT_PUBLIC_SAIGON_RPC_URL,
  'https://saigon-testnet.roninchain.com/rpc',
  'NEXT_PUBLIC_SAIGON_RPC_URL',
);
export const WS_URL = text(process.env.NEXT_PUBLIC_WS_URL, 'wss://ws.cryptoduels.gg');
export const WAYPOINT_CLIENT_ID = text(process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID, '');
export const WC_PROJECT_ID = text(process.env.NEXT_PUBLIC_WC_PROJECT_ID, '');
export const BOT_ADDRESS = text(process.env.NEXT_PUBLIC_BOT_ADDRESS, '');
export const FEATURE_FLAGS = text(process.env.NEXT_PUBLIC_FEATURE_FLAGS, '');
export const MOCK_MODE = parseBooleanEnv(process.env.NEXT_PUBLIC_MOCK_MODE);
export const AGENTATION_ENDPOINT = process.env.NEXT_PUBLIC_AGENTATION_ENDPOINT;
export const SITE_URL = text(process.env.NEXT_PUBLIC_SITE_URL, 'https://cryptoduels.app');
export const API_URL = text(process.env.NEXT_PUBLIC_API_URL, '');
export const INTEGRATION_MODE = parseBooleanEnv(process.env.NEXT_PUBLIC_INTEGRATION_MODE);
export const E2E = parseBooleanEnv(process.env.NEXT_PUBLIC_E2E);
export const VERCEL_ENV = process.env.NEXT_PUBLIC_VERCEL_ENV;
