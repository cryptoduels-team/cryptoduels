/**
 * Property-based invariants for AmountInputValidator — §1 of `docs/constitutions/WALLET-CONSTITUTION.md`.
 * fast-check 4.7. 2 INV-X / 2 it() blocks (split por branch — accepts vs rejects).
 *
 * El validator es la primera línea contra inputs maliciosos antes de `parseUnits`.
 * Property: acepta digit-only strings con ≤2 decimales y rechaza todo lo demás.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidAmountInput } from './amount-validator';

describe('AmountInputValidator · property-based invariants', () => {
  // ─── INV-AmountInputAcceptsValid ──────────────────────────────────────
  //
  // Para CUALQUIER string compuesto solo por dígitos, máximo un punto, y como mucho
  // 2 dígitos tras el punto, isValidAmountInput retorna true. Incluye el empty string
  // (campo borrado).
  //
  // Why it matters: si rechazara valores válidos, el usuario no podría tipear el monto.

  it('INV-AmountInputAcceptsValid — strings con dígitos + ≤1 punto + ≤2 decimales pasan', () => {
    fc.assert(
      fc.property(
        // Generar el integer part (0 o más dígitos).
        fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 0, maxLength: 12 }),
        // Generar entre 0 y 2 decimales (con o sin punto).
        fc.oneof(
          fc.constant(''), // sin parte decimal y sin punto.
          fc.constant('.'), // punto sin decimales (regex `\d{0,2}` permite 0 chars).
          fc
            .string({ unit: fc.constantFrom(...'0123456789'), minLength: 1, maxLength: 2 })
            .map((d) => `.${d}`),
        ),
        (intPart, decPart) => {
          const amount = `${intPart}${decPart}`;

          // Sanity: el string construido cumple el regex contractual (rules out un
          // bug en la arbitrary que generara strings inválidos con esta forma).
          expect(/^\d*\.?\d{0,2}$/.test(amount)).toBe(true);

          // Invariant: el validator acepta cualquier string que cumpla la forma.
          expect(isValidAmountInput(amount)).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-AmountInputRejectsInvalid ────────────────────────────────────
  //
  // Para strings con letras, 3+ decimales, múltiples puntos, prefijo signo,
  // notación científica, espacios internos, unicode no-ASCII: retorna false.
  //
  // Why it matters: el campo es la primera línea contra inputs maliciosos antes de
  // parseUnits. Si aceptara `"1e10"`, el usuario tipearía un monto que parseUnits
  // luego rechazaría con un error críptico ("Invalid decimal number").

  it('INV-AmountInputRejectsInvalid — letras, 3+ decimales, signos, notación científica fallan', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          // (1) Strings con letras: pueden estar al inicio, al final o en medio.
          fc.string({ unit: fc.constantFrom(...'abcdefghij'), minLength: 1, maxLength: 5 }),
          // (2) Dígitos + carta intercalada.
          fc
            .tuple(
              fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 1, maxLength: 3 }),
              fc.constantFrom('a', 'b', 'x'),
              fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 1, maxLength: 3 }),
            )
            .map(([a, c, b]) => `${a}${c}${b}`),
          // (3) 3 o más decimales.
          fc.integer({ min: 3, max: 10 }).map((n) => `0.${'1'.repeat(n)}`),
          // (4) Múltiples puntos.
          fc.constant('1.2.3'),
          fc.constant('..'),
          fc.constant('1..2'),
          // (5) Prefijo signo.
          fc.constant('-1'),
          fc.constant('+1'),
          fc.constant('-0.5'),
          // (6) Notación científica.
          fc.constant('1e5'),
          fc.constant('1E5'),
          fc.constant('1.5e2'),
          // (7) Espacios internos o externos.
          fc.constant(' 1'),
          fc.constant('1 '),
          fc.constant('1 0'),
          fc.constant('1.\t5'),
          // (8) Unicode / símbolos.
          fc.constant('1$'),
          fc.constant('€1'),
          fc.constant('1×2'),
        ),
        (amount) => {
          // Sanity: el string realmente NO matchea el regex contractual (rules out
          // arbitrary que generara casos válidos por accidente).
          expect(/^\d*\.?\d{0,2}$/.test(amount)).toBe(false);

          // Invariant: el validator rechaza cualquier string fuera de la forma.
          expect(isValidAmountInput(amount)).toBe(false);
        },
      ),
      { numRuns: 25 },
    );
  });
});
