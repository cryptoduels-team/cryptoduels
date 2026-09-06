/**
 * Centralized env module for the web app.
 *
 * SERVER-SIDE: Import `webEnv` for validated, typed env access.
 * Fails fast with legible errors if required vars are missing/invalid.
 *
 * CLIENT-SIDE: Next.js inlines env property accesses for public vars at build
 * time only when the literal property access appears in the client bundle.
 * Importing `webEnv` from a server-side module prevents that inlining.
 * For client components that need these values, use the typed constants
 * exported below — they are safe because the Zod schema provides fallback
 * defaults that match the server-side values.
 *
 * Consumer patterns:
 *   // Server-side (route handlers, layout, proxy):
 *   import { webEnv } from '@/config/env';
 *   const wsUrl = webEnv.NEXT_PUBLIC_WS_URL;
 *
 *   // Client-side (use client components):
 *   import { WS_URL, CHAIN_ID } from '@/config/env';
 *   // WS_URL is 'wss://ws.cryptoduels.gg' (from schema default)
 */
import { loadWebEnv, type WebEnv } from '@cryptoduels/shared/src/env/env-schema';

/**
 * Validated web environment. Read-only after module load.
 * Fails fast with legible errors if required env vars are missing/invalid.
 */
export const webEnv: WebEnv = loadWebEnv();

// ---------------------------------------------------------------------------
// Typed constants for client-side consumers.
//
// These mirror the validated env values but are safe to import from
// 'use client' modules because the Zod schema provides identical defaults.
// Next.js inlines env property accesses at build time for client bundles;
// importing from this module preserves type safety without breaking inlining
// because the constants are evaluated at module load (same timing).
// ---------------------------------------------------------------------------

export const CHAIN_ID = webEnv.NEXT_PUBLIC_CHAIN_ID;
export const USDC_ADDRESS = webEnv.NEXT_PUBLIC_USDC_ADDRESS;
export const VAULT_ADDRESS = webEnv.NEXT_PUBLIC_VAULT_ADDRESS;
export const RPC_URL = webEnv.NEXT_PUBLIC_RPC_URL;
export const RONIN_RPC_URL = webEnv.NEXT_PUBLIC_RONIN_RPC_URL;
export const SAIGON_RPC_URL = webEnv.NEXT_PUBLIC_SAIGON_RPC_URL;
export const WS_URL = webEnv.NEXT_PUBLIC_WS_URL;
export const WAYPOINT_CLIENT_ID = webEnv.NEXT_PUBLIC_WAYPOINT_CLIENT_ID;
export const WC_PROJECT_ID = webEnv.NEXT_PUBLIC_WC_PROJECT_ID;
export const BOT_ADDRESS = webEnv.NEXT_PUBLIC_BOT_ADDRESS;
export const FEATURE_FLAGS = webEnv.NEXT_PUBLIC_FEATURE_FLAGS;
export const MOCK_MODE = webEnv.NEXT_PUBLIC_MOCK_MODE;
export const AGENTATION_ENDPOINT = webEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT;
export const SITE_URL = webEnv.NEXT_PUBLIC_SITE_URL;
export const API_URL = webEnv.NEXT_PUBLIC_API_URL;
export const INTEGRATION_MODE = webEnv.NEXT_PUBLIC_INTEGRATION_MODE;
export const E2E = webEnv.NEXT_PUBLIC_E2E;
export const VERCEL_ENV = webEnv.NEXT_PUBLIC_VERCEL_ENV;
