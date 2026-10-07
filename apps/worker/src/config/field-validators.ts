/**
 * Field-level environment variable validators.
 *
 * These helpers read from `process.env`, apply format validation, and either
 * return the cleaned value or exit the process with a structured error.
 * They are used both by the Zod schema transforms (env-schema.ts) and by the
 * runtime config assembly (buildConfig in env-validator.ts).
 */

import { logger } from '../logger.js';
import { parseSafeInt } from './env-schema.js';

// ---------------------------------------------------------------------------
// Required / optional helpers
// ---------------------------------------------------------------------------

/**
 * Read a required env var. Logs the variable name and exits if missing.
 * Whitespace and surrounding quotes are stripped (Railway deploys can add these).
 */
export function required(name: string): string {
  const raw = process.env[name];
  if (!raw) {
    logger.error('config:missing_env', { variable: name });
    process.exit(1);
  }
  return raw.trim().replace(/^['"]|['"]$/g, '');
}

/** Read an optional env var with a string fallback. */
export function optional(name: string, fallback: string): string {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw.trim().replace(/^['"]|['"]$/g, '');
}

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;

/**
 * Validate that a private key matches 0x + 64 hex chars.
 * Logs detailed diagnostics and exits on mismatch.
 */
export function validatePrivateKey(name: string, value: string): `0x${string}` {
  if (PRIVATE_KEY_RE.test(value)) return value as `0x${string}`;

  logger.error('config:invalid_private_key', {
    variable: name,
    length: value.length,
    startsWithOx: value.startsWith('0x'),
    hasWhitespace: /\s/.test(value),
  });
  process.exit(1);
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Validate that a value matches 0x + 40 hex chars (Ethereum address).
 */
export function validateAddress(value: string, name: string): `0x${string}` {
  if (ADDRESS_RE.test(value)) return value as `0x${string}`;

  logger.error('config:invalid_address', { variable: name });
  process.exit(1);
}

/**
 * Read an optional env var and parse it as a safe integer.
 * Falls back to the provided default. Logs and exits if the value is present
 * but not a valid safe integer.
 */
export function optionalInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  return parseSafeInt(cleaned);
}

/**
 * Read an optional env var and parse it as a strictly positive safe integer
 * (>= 1). Refuses 0, negative numbers, NaN, and empty strings — values that
 * would silently brick the running service (e.g. cap=0 → reject every
 * connection).
 */
export function optionalPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  const n = parseSafeInt(cleaned);
  if (n < 1) {
    logger.error('config:invalid_positive_int', { variable: name, value: cleaned });
    process.exit(1);
  }
  return n;
}
