/**
 * Property-based invariants for CircuitBreaker — §1 of `docs/INFRA-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 4 it() blocks (INV-CircuitHalfOpenProbeOutcome split en 2: success + failure).
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './circuit-breaker.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

const OK = async (): Promise<string> => 'ok';
const FAIL = async (): Promise<never> => {
  throw new Error('boom');
};

describe('CircuitBreaker · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-CircuitClosedThresholdBound ──────────────────────────────────
  //
  // Para failureThreshold = K (random ∈ [1, 10]), tras K-1 fallos consecutivos
  // el state sigue CLOSED; en el K-ésimo fallo transiciona a OPEN exactamente.
  //
  // Why it matters: off-by-one en threshold → breaker se abre antes (UX rota
  // por falsos positivos) o después (cascadas no contenidas tumban el worker).

  it('INV-CircuitClosedThresholdBound — K-1 stays CLOSED, K-th opens', async () => {
    await fc.assert(
      fc.asyncProperty(
        // min: 2 garantiza que el "K-1 stays CLOSED" loop body ejecuta ≥1 iteración
        // en cada run (K=1 sería degenerado: 0 iter del loop, sólo el K-th fail).
        // K=1 está implícitamente cubierto por INV-CircuitOpenFailFast (que trip-ea
        // el breaker desde failureThreshold=1 antes de su propio assertion en OPEN).
        fc.integer({ min: 2, max: 10 }),
        async (threshold) => {
          const cb = new CircuitBreaker({
            name: 'prop',
            failureThreshold: threshold,
            // resetTimeoutMs alto para que la auto-transición OPEN→HALF_OPEN
            // no contamine la observación del estado en este property.
            resetTimeoutMs: 60_000,
          });

          // K-1 fallos consecutivos: state debe seguir CLOSED.
          for (let i = 0; i < threshold - 1; i++) {
            await expect(cb.execute(FAIL)).rejects.toThrow('boom');
          }
          expect(cb.currentState).toBe('CLOSED');

          // K-ésimo fallo: transiciona a OPEN exactamente aquí.
          await expect(cb.execute(FAIL)).rejects.toThrow('boom');
          expect(cb.currentState).toBe('OPEN');
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-CircuitOpenFailFast ──────────────────────────────────────────
  //
  // En state OPEN (con nextAttemptAt > now), execute(fn) NUNCA invoca fn
  // y siempre throws CircuitOpenError, sin importar el número de intentos.
  //
  // Why it matters: esta es la razón de existir del breaker — cortar la ola
  // de calls a un dependency caído. Si fn se ejecuta una sola vez en OPEN,
  // el contrato se rompe y el dependency en recuperación recibe tráfico.

  it('INV-CircuitOpenFailFast — OPEN nunca invoca fn (any number of attempts)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        // Número de intentos a hacer en estado OPEN — todos deben rechazar sin invocar.
        fc.integer({ min: 1, max: 20 }),
        async (threshold, attemptsInOpen) => {
          const cb = new CircuitBreaker({
            name: 'prop',
            failureThreshold: threshold,
            resetTimeoutMs: 60_000,
          });

          // Trip the breaker.
          for (let i = 0; i < threshold; i++) {
            await expect(cb.execute(FAIL)).rejects.toThrow();
          }
          // Sanity: breaker is now OPEN (rules out vacuous pass).
          expect(cb.currentState).toBe('OPEN');

          // En OPEN: cualquier intento debe ser rejected sin invocar fn.
          const spy = vi.fn(OK);
          for (let i = 0; i < attemptsInOpen; i++) {
            await expect(cb.execute(spy)).rejects.toThrow(CircuitOpenError);
          }

          // Invariant: spy NUNCA fue invocada.
          expect(spy).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-CircuitHalfOpenProbeOutcome (split en 2 it() blocks) ─────────
  //
  // En state HALF_OPEN, una probe exitosa transiciona a CLOSED y resetea failures = 0;
  // una probe fallida transiciona de vuelta a OPEN.
  //
  // Why split: dos branches mutuamente excluyentes (success path vs failure path).
  // Single it() con if/else dejaría una de las dos sin ejecutar bajo shrink que
  // converge a una sola rama (branch-coverage-property-test-gap anti-pattern).

  it('INV-CircuitHalfOpenProbeOutcome — probe success → CLOSED', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1_000, max: 30_000 }),
        async (threshold, resetMs) => {
          const cb = new CircuitBreaker({
            name: 'prop',
            failureThreshold: threshold,
            resetTimeoutMs: resetMs,
          });

          // Trip → OPEN.
          for (let i = 0; i < threshold; i++) {
            await expect(cb.execute(FAIL)).rejects.toThrow();
          }
          expect(cb.currentState).toBe('OPEN');

          // Advance past resetTimeoutMs → auto-transition to HALF_OPEN.
          vi.advanceTimersByTime(resetMs);
          expect(cb.currentState).toBe('HALF_OPEN');

          // Successful probe: must transition to CLOSED.
          const result = await cb.execute(OK);

          // Invariant 1: probe returned OK result.
          expect(result).toBe('ok');
          // Invariant 2: state transitioned to CLOSED.
          expect(cb.currentState).toBe('CLOSED');
        },
      ),
      { numRuns: 20 },
    );
  });

  it('INV-CircuitHalfOpenProbeOutcome — probe failure → OPEN', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1_000, max: 30_000 }),
        async (threshold, resetMs) => {
          const cb = new CircuitBreaker({
            name: 'prop',
            failureThreshold: threshold,
            resetTimeoutMs: resetMs,
          });

          for (let i = 0; i < threshold; i++) {
            await expect(cb.execute(FAIL)).rejects.toThrow();
          }
          expect(cb.currentState).toBe('OPEN');

          vi.advanceTimersByTime(resetMs);
          // Sanity: HALF_OPEN reached.
          expect(cb.currentState).toBe('HALF_OPEN');

          // Failed probe: must transition back to OPEN immediately (without waiting threshold).
          await expect(cb.execute(FAIL)).rejects.toThrow('boom');

          // Invariant: state is OPEN again (not HALF_OPEN, not CLOSED).
          expect(cb.currentState).toBe('OPEN');
        },
      ),
      { numRuns: 20 },
    );
  });
});
