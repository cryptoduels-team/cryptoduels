import { loadWebEnv, type WebEnv } from '@cryptoduels/shared/src/env/env-schema';

/**
 * Validated web environment — server only.
 *
 * loadWebEnv() deliberately throws when it finds no process.exit, which catches
 * the server env being bundled for the browser. That makes this module unsafe to
 * import from a 'use client' component: those must use the typed constants in
 * '@/config/env', which are derived from public values only.
 *
 * Read-only after module load. Fails fast with a legible error when a required
 * variable is missing or invalid.
 */
export const webEnv: WebEnv = loadWebEnv();
