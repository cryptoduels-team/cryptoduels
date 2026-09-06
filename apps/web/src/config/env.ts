/**
 * Server-side env validation for the web app.
 *
 * Validates NEXT_PUBLIC_* env vars at module load using the shared Zod schema.
 * Import from server-side code only (not in browser bundles).
 *
 * Consumer pattern:
 *   import { webEnv } from '@/config/env';
 *   const wsUrl = webEnv.NEXT_PUBLIC_WS_URL;
 */
import { loadWebEnv, type WebEnv } from '@cryptoduels/shared/src/env/env-schema';

/**
 * Validated web environment. Read-only after module load.
 * Fails fast with legible errors if required env vars are missing/invalid.
 */
export const webEnv: WebEnv = loadWebEnv();
