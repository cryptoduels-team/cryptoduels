/**
 * Saga configuration — timeouts, caps, and validation.
 *
 * Default VRF timeout: 120s (VRF Ronin typically <30s; 120s = 2x headroom).
 * Max allowed: 24h (86_400_000ms). Values above the cap are clamped with a warning.
 */

import { logger } from '../logger.js';

/** Default saga timeout in milliseconds (120s). VRF Ronin typically <30s. */
export const DEFAULT_SAGA_TIMEOUT_MS = 120_000;

/** Maximum allowed saga timeout — 24 hours (86_400_000ms). Values above this are clamped. */
export const SAGA_MAX_TIMEOUT_MS = 86_400_000;

/**
 * Validate a saga timeout value. Clamps to the max cap if exceeded,
 * and returns the effective timeout in milliseconds.
 */
export function validateSagaTimeout(ms: number): number {
  // Truly invalid values: 0, negative, NaN
  if (ms <= 0 || Number.isNaN(ms)) {
    logger.warn('config:saga_timeout_invalid', {
      value: ms,
      fallback: DEFAULT_SAGA_TIMEOUT_MS,
    });
    return DEFAULT_SAGA_TIMEOUT_MS;
  }
  // Infinity or values above max → clamp
  if (ms > SAGA_MAX_TIMEOUT_MS) {
    logger.warn('config:saga_timeout_clamped', {
      requested: ms,
      clamped: SAGA_MAX_TIMEOUT_MS,
      reason: 'exceeds 24h max',
    });
    return SAGA_MAX_TIMEOUT_MS;
  }
  return ms;
}
