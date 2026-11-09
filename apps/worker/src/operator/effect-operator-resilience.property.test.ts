/**
 * Property-based invariants for effect-operator-resilience — §7 of
 * `docs/constitutions/INFRA-CONSTITUTION.md`. fast-check 4.10. 2 INV-X / 2 it() blocks.
 */

import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  enforceOperatorGasCaps,
  GAS_FEE_CAP,
  GAS_FLOOR_PRIORITY_FEE,
  isDeterministicRevert,
  isTransientOperatorError,
} from './effect-operator-resilience.js';
import type { GasParams } from './rbf.js';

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

        // The constants themselves are pinned to the documented values so a
        // silent change of the caps also fails here.
        expect(GAS_FEE_CAP).toBe(200_000_000_000n);
        expect(GAS_FLOOR_PRIORITY_FEE).toBe(20_000_000_000n);

        // INV: maxFeePerGas never exceeds GAS_FEE_CAP (200 gwei).
        expect(result.maxFeePerGas).toBeLessThanOrEqual(GAS_FEE_CAP);

        // INV: maxPriorityFeePerGas is within [GAS_FLOOR_PRIORITY_FEE, GAS_FEE_CAP].
        expect(result.maxPriorityFeePerGas).toBeGreaterThanOrEqual(GAS_FLOOR_PRIORITY_FEE);
        expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(GAS_FEE_CAP);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-OperatorGasInvariantPriorityLeMaxFee ──────────────────────────
  //
  // enforceOperatorGasCaps siempre garantiza maxPriorityFeePerGas ≤ maxFeePerGas.
  // Esto es obligatorio: viem rechaza cualquier transacción con priority > maxFee.
  //
  // Why it matters: S3 — on Ronin L2 base fee ≈ 1 gwei, the priority floor
  // (20 gwei) exceeded the viem-returned maxFee (≈3 gwei), causing all sends
  // to fail. This invariant covers that case and every other input.

  it('INV-OperatorGasInvariantPriorityLeMaxFee — priority nunca supera maxFee', async () => {
    await fc.assert(
      fc.property(fc.bigInt(), fc.bigInt(), (rawPriority, rawFee) => {
        const params: GasParams = {
          maxPriorityFeePerGas: rawPriority,
          maxFeePerGas: rawFee,
        };

        const result = enforceOperatorGasCaps(params);

        expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(result.maxFeePerGas);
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

  it('INV-OperatorErrorClassificationStable — estable + mutuamente excluyente + positivos conocidos', async () => {
    // Known-positive samples: without these, a classifier that always returns
    // false would satisfy stability and exclusivity trivially.
    const deterministicSamples = [
      new Error('execution reverted: insufficient balance'),
      new Error('insufficient funds for gas'),
      new Error('call revert exception (return data)'),
      Object.assign(new Error('revert'), { name: 'ContractFunctionExecutionError' }),
    ];
    const transientSamples = [
      new Error('ECONNRESET'),
      new Error('rate limit exceeded'),
      new Error('nonce too low'),
      new Error('socket hang up'),
      new Error('-32005: capacity exceeded'),
    ];

    // INV 0: known positives classify correctly and exclusively.
    for (const err of deterministicSamples) {
      expect(isDeterministicRevert(err)).toBe(true);
      expect(isTransientOperatorError(err)).toBe(false);
    }
    for (const err of transientSamples) {
      expect(isTransientOperatorError(err)).toBe(true);
      expect(isDeterministicRevert(err)).toBe(false);
    }

    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.string({ minLength: 1, maxLength: 80 }), fc.anything()),
        async (input) => {
          // Build an Error for classification tests (both functions check instanceof Error).
          // fc.anything() can emit objects whose toString is a non-callable
          // (e.g. {toString: 0}) — String() would throw. Serialize defensively.
          const text =
            typeof input === 'string'
              ? input
              : (() => {
                  try {
                    return JSON.stringify(input) ?? String(input);
                  } catch {
                    return 'unserializable-input';
                  }
                })();
          const err = input instanceof Error ? input : new Error(text);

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
