/**
 * Property-based invariants for effect-operator-resilience — §7 of
 * `docs/constitutions/INFRA-CONSTITUTION.md`. fast-check 4.10. 2 INV-X / 2 it() blocks.
 */

import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enforceOperatorGasCaps,
  type GasParams,
  isDeterministicRevert,
  isTransientOperatorError,
} from './effect-operator-resilience.js';

describe('effect-operator-resilience · property-based invariants', () => {
  beforeEach(() => vi.clearAllMocks());

  // ─── INV-OperatorGasCapsBounded ────────────────────────────────────────
  //
  // enforceOperatorGasCaps clampa cualquier input de gas dentro del rango:
  //   maxFeePerGas ≤ GAS_FEE_CAP (200 gwei)
  //   maxPriorityFeePerGas ∈ [GAS_FLOOR_PRIORITY_FEE, GAS_FEE_CAP] (20-200 gwei)
  //
  // Why it matters: sin clamping, un cliente podría enviar gas params
  // arbitrariamente altos (ataque DOS) o arbitrariamente bajos (tx no incluida).

  it('INV-OperatorGasCapsBounded — gas params siempre dentro de [GAS_FLOOR, GAS_FEE_CAP]', async () => {
    await fc.assert(
      fc.property(fc.bigInt(), fc.bigInt(), (rawPriority, rawFee) => {
        const params: GasParams = {
          maxPriorityFeePerGas: rawPriority,
          maxFeePerGas: rawFee,
        };

        const result = enforceOperatorGasCaps(params);

        // INV: maxFeePerGas never exceeds GAS_FEE_CAP (200 gwei).
        expect(result.maxFeePerGas).toBeLessThanOrEqual(200_000_000_000n);

        // INV: maxPriorityFeePerGas is within [GAS_FLOOR_PRIORITY_FEE, GAS_FEE_CAP].
        expect(result.maxPriorityFeePerGas).toBeGreaterThanOrEqual(20_000_000_000n);
        expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(200_000_000_000n);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-OperatorErrorClassificationStable ─────────────────────────────
  //
  // isDeterministicRevert e isTransientOperatorError son estables por input
  // (llamar dos veces da la misma respuesta) y mutuamente excluyentes
  // (nunca ambas true para el mismo input), en una muestra representativa.
  //
  // Why it matters: inestabilidad causaría reintentos erróneos o pérdida
  // de reverts; solapamiento causaría clasificación dual y error typed wrong.

  it('INV-OperatorErrorClassificationStable — estable + mutuamente excluyente', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.string({ minLength: 1, maxLength: 80 }), fc.anything()),
        async (input) => {
          // Build an Error for classification tests (both functions check instanceof Error).
          const err =
            typeof input === 'string'
              ? new Error(input)
              : input instanceof Error
                ? input
                : new Error(String(input));

          const det1 = isDeterministicRevert(err);
          const trans1 = isTransientOperatorError(err);

          // Second call — verify stability.
          const det2 = isDeterministicRevert(err);
          const trans2 = isTransientOperatorError(err);

          // INV 1: stable per input — calling twice gives the same answer.
          expect(det2).toBe(det1);
          expect(trans2).toBe(trans1);

          // INV 2: mutually exclusive — never both true.
          expect(det1 && trans1).toBe(false);
        },
      ),
      { numRuns: 25 },
    );
  });
});
