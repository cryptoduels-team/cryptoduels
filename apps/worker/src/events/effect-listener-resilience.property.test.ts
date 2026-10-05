/**
 * Property-based invariants for effect-listener-resilience — §6 of
 * `docs/constitutions/INFRA-CONSTITUTION.md`. fast-check 4.10. 2 INV-X / 2 it() blocks.
 */

import { Ref } from 'effect';
import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceCheckpointAtomic,
  deduplicateEvent,
  getCheckpoint,
  makeCheckpointRef,
} from './effect-listener-resilience.js';

describe('effect-listener-resilience · property-based invariants', () => {
  beforeEach(() => vi.clearAllMocks());

  // ─── INV-ListenerCheckpointMonotonic ───────────────────────────────────
  //
  // advanceCheckpointAtomic nunca retrocede el checkpoint: para cualquier
  // secuencia de block numbers, el valor final es el máximo acumulado y
  // el checkpoint nunca disminuye entre llamadas consecutivas.
  //
  // Why it matters: monotonía del checkpoint para manejar reorgs correctamente;
  // si un crash deja el checkpoint atrasado, se re-procesan eventos duplicados.

  it('INV-ListenerCheckpointMonotonic — nunca retrocede, final = running max', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.bigInt({ min: 0n }), { minLength: 1 }), async (blocks) => {
        const ref = makeCheckpointRef();
        let runningMax = 0n;
        let prevCheckpoint = getCheckpoint(ref);

        for (const bn of blocks) {
          await advanceCheckpointAtomic(ref, bn);
          const current = getCheckpoint(ref);

          // INV 1: no retrocede — checkpoint never decreases.
          expect(current).toBeGreaterThanOrEqual(prevCheckpoint);

          // INV 2: checkpoint >= running max of all values seen so far.
          expect(current).toBeGreaterThanOrEqual(runningMax);

          // Update running max.
          runningMax = bn > runningMax ? bn : runningMax;
          prevCheckpoint = current;
        }

        // INV 3: el valor final es exactamente el máximo acumulado.
        expect(getCheckpoint(ref)).toBe(runningMax);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-ListenerEventKeyDedup ─────────────────────────────────────────
  //
  // deduplicateEvent + eventKey deduplican exactamente los pares repetidos
  // (txHash, logIndex) y nunca rechazan pares distintos.
  //
  // Why it matters: sin dedup, eventos se procesan dos veces (doble pago);
  // con dedup agresivo, se pierden eventos nuevos.

  it('INV-ListenerEventKeyDedup — first=true, duplicates=false, distinct always true', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Force duplicates: append a copy of the first half so the duplicate
        // branch (first=false) is actually exercised — random strings alone
        // almost never collide.
        fc
          .array(fc.string({ minLength: 1, maxLength: 32 }), { minLength: 1, maxLength: 20 })
          .chain((keys) =>
            keys.length > 0
              ? fc.constant([...keys, ...keys.slice(0, Math.ceil(keys.length / 2))])
              : fc.constant(keys),
          ),
        async (keys) => {
          // Create a Ref wrapping a mutable Set.
          // The API expects Ref.Ref<ReadonlySet<string>>. makeUnsafe is generic:
          // typing the element as the readonly view at creation keeps Ref.update
          // sound (the underlying Set stays mutable, the Ref only ever widens it).
          const seenRef = Ref.makeUnsafe<ReadonlySet<string>>(new Set<string>());

          // Track actual results for assertion.
          const results: boolean[] = [];
          for (const key of keys) {
            results.push(deduplicateEvent(seenRef, key));
          }

          // Verify the dedup invariant: first occurrence = true, subsequent = false.
          const observed = new Set<string>();
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (observed.has(key)) {
              // Duplicate key: must return false.
              expect(results[i]).toBe(false);
            } else {
              // First occurrence: must return true.
              expect(results[i]).toBe(true);
              observed.add(key);
            }
          }
        },
      ),
      { numRuns: 25 },
    );
  });
});
