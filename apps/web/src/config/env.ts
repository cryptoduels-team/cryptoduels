import { parseEnv, webEnvSchema } from '@cryptoduels/shared/src/env/env-schema';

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
 * Next.js inlines NEXT_PUBLIC_* into a client bundle only for literal member
 * accesses, so every value is read literally below. webEnvSchema supplies the
 * same fallback defaults the server uses.
 */
const publicEnv = parseEnv(
  {
    NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
    NEXT_PUBLIC_USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS,
    NEXT_PUBLIC_VAULT_ADDRESS: process.env.NEXT_PUBLIC_VAULT_ADDRESS,
    NEXT_PUBLIC_RPC_URL: process.env.NEXT_PUBLIC_RPC_URL,
    NEXT_PUBLIC_RONIN_RPC_URL: process.env.NEXT_PUBLIC_RONIN_RPC_URL,
    NEXT_PUBLIC_SAIGON_RPC_URL: process.env.NEXT_PUBLIC_SAIGON_RPC_URL,
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
    NEXT_PUBLIC_WAYPOINT_CLIENT_ID: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID,
    NEXT_PUBLIC_WC_PROJECT_ID: process.env.NEXT_PUBLIC_WC_PROJECT_ID,
    NEXT_PUBLIC_BOT_ADDRESS: process.env.NEXT_PUBLIC_BOT_ADDRESS,
    NEXT_PUBLIC_FEATURE_FLAGS: process.env.NEXT_PUBLIC_FEATURE_FLAGS,
    NEXT_PUBLIC_MOCK_MODE: process.env.NEXT_PUBLIC_MOCK_MODE,
    NEXT_PUBLIC_AGENTATION_ENDPOINT: process.env.NEXT_PUBLIC_AGENTATION_ENDPOINT,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_INTEGRATION_MODE: process.env.NEXT_PUBLIC_INTEGRATION_MODE,
    NEXT_PUBLIC_E2E: process.env.NEXT_PUBLIC_E2E,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  },
  webEnvSchema,
);

export const CHAIN_ID = publicEnv.NEXT_PUBLIC_CHAIN_ID;
export const USDC_ADDRESS = publicEnv.NEXT_PUBLIC_USDC_ADDRESS;
export const VAULT_ADDRESS = publicEnv.NEXT_PUBLIC_VAULT_ADDRESS;
export const RPC_URL = publicEnv.NEXT_PUBLIC_RPC_URL;
export const RONIN_RPC_URL = publicEnv.NEXT_PUBLIC_RONIN_RPC_URL;
export const SAIGON_RPC_URL = publicEnv.NEXT_PUBLIC_SAIGON_RPC_URL;
export const WS_URL = publicEnv.NEXT_PUBLIC_WS_URL;
export const WAYPOINT_CLIENT_ID = publicEnv.NEXT_PUBLIC_WAYPOINT_CLIENT_ID;
export const WC_PROJECT_ID = publicEnv.NEXT_PUBLIC_WC_PROJECT_ID;
export const BOT_ADDRESS = publicEnv.NEXT_PUBLIC_BOT_ADDRESS;
export const FEATURE_FLAGS = publicEnv.NEXT_PUBLIC_FEATURE_FLAGS;
export const MOCK_MODE = publicEnv.NEXT_PUBLIC_MOCK_MODE;
export const AGENTATION_ENDPOINT = publicEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT;
export const SITE_URL = publicEnv.NEXT_PUBLIC_SITE_URL;
export const API_URL = publicEnv.NEXT_PUBLIC_API_URL;
export const INTEGRATION_MODE = publicEnv.NEXT_PUBLIC_INTEGRATION_MODE;
export const E2E = publicEnv.NEXT_PUBLIC_E2E;
export const VERCEL_ENV = publicEnv.NEXT_PUBLIC_VERCEL_ENV;
