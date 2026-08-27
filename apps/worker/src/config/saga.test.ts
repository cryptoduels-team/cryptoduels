/**
 * Saga configuration — timeout validation tests.
 *
 * Covers:
 *   T1: Default timeout is 120s
 *   T2: Values below max pass through
 *   T3: Values above 24h max are clamped
 *   T4: Invalid values (0, negative, NaN) return default
 */

import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SAGA_TIMEOUT_MS,
  SAGA_MAX_TIMEOUT_MS,
  validateSagaTimeout,
} from './saga.js';

describe('saga config', () => {
  // ── T1: Default is 120s ─────────────────────────────────────────────

  it('T1.1 — DEFAULT_SAGA_TIMEOUT_MS is 120_000', () => {
    expect(DEFAULT_SAGA_TIMEOUT_MS).toBe(120_000);
  });

  it('T1.2 — validateSagaTimeout(120_000) returns 120_000', () => {
    expect(validateSagaTimeout(120_000)).toBe(120_000);
  });

  it('T1.3 — default timeout fits within 24h max', () => {
    expect(DEFAULT_SAGA_TIMEOUT_MS).toBeLessThanOrEqual(SAGA_MAX_TIMEOUT_MS);
  });

  // ── T2: Values below max pass through ───────────────────────────────

  it('T2.1 — 30_000 passes through unchanged', () => {
    expect(validateSagaTimeout(30_000)).toBe(30_000);
  });

  it('T2.2 — 1_000 passes through unchanged', () => {
    expect(validateSagaTimeout(1_000)).toBe(1_000);
  });

  it('T2.3 — exactly at max passes through unchanged', () => {
    expect(validateSagaTimeout(SAGA_MAX_TIMEOUT_MS)).toBe(SAGA_MAX_TIMEOUT_MS);
  });

  // ── T3: Values above 24h max are clamped ────────────────────────────

  it('T3.1 — 100_000_000 (27h) clamped to 86_400_000', () => {
    expect(validateSagaTimeout(100_000_000)).toBe(SAGA_MAX_TIMEOUT_MS);
  });

  it('T3.2 — Infinity clamped to max', () => {
    expect(validateSagaTimeout(Infinity)).toBe(SAGA_MAX_TIMEOUT_MS);
  });

  // ── T4: Invalid values return default ───────────────────────────────

  it('T4.1 — zero returns default', () => {
    expect(validateSagaTimeout(0)).toBe(DEFAULT_SAGA_TIMEOUT_MS);
  });

  it('T4.2 — negative returns default', () => {
    expect(validateSagaTimeout(-1_000)).toBe(DEFAULT_SAGA_TIMEOUT_MS);
  });

  it('T4.3 — NaN returns default', () => {
    expect(validateSagaTimeout(NaN)).toBe(DEFAULT_SAGA_TIMEOUT_MS);
  });

  it('T4.4 — logs warning on clamp', async () => {
    const { logger } = await import('../logger.js');
    const warnSpy = vi.spyOn(logger, 'warn');

    validateSagaTimeout(100_000_000);

    expect(warnSpy).toHaveBeenCalledWith(
      'config:saga_timeout_clamped',
      expect.objectContaining({
        requested: 100_000_000,
        clamped: SAGA_MAX_TIMEOUT_MS,
      }),
    );
  });
});