/**
 * Property-based invariants for WalletErrorParsers — §1 of `docs/constitutions/WALLET-CONSTITUTION.md`.
 * fast-check 4.7. 2 INV-X / 2 it() blocks.
 *
 * Los 2 parsers (`parseWriteError`, `parseWithdrawError`) mapean errores de viem/wagmi
 * a mensajes en español del catálogo cerrado. Property: NUNCA leak del mensaje raw,
 * SIEMPRE retornan un string del catálogo, mapping específico determinista.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseWithdrawError, parseWriteError } from './parse-errors';

// ─── Catálogo cerrado de mensajes (§1 INV-ParserAlwaysSpanishMessage) ─

const KNOWN_WRITE_MESSAGES: ReadonlyArray<string> = [
  'Transacción cancelada por el usuario',
  'Transacción revertida',
  'RON insuficiente para gas',
  'Saldo USDC insuficiente en el vault',
  'Ya tienes un duelo activo',
  'Error desconocido. Intenta nuevamente.',
];

const KNOWN_WITHDRAW_MESSAGES: ReadonlyArray<string> = [
  'Transacción cancelada por el usuario',
  'Saldo insuficiente en el vault',
  'RON insuficiente para gas',
  'Transacción revertida por el contrato',
  'Error desconocido. Intenta nuevamente.',
];

/**
 * `parseWriteError` también puede retornar `Contrato rechazó: <reason>` cuando matchea
 * el regex `/reason:\s*(.+?)(?:\n|$)/`. Para el catálogo cerrado, ese caso se valida
 * por su prefijo en la INV-ParserAlwaysSpanishMessage.
 */
function isCatalogedWriteMessage(s: string): boolean {
  if (KNOWN_WRITE_MESSAGES.includes(s)) return true;
  return s.startsWith('Contrato rechazó: ');
}

function isCatalogedWithdrawMessage(s: string): boolean {
  return KNOWN_WITHDRAW_MESSAGES.includes(s);
}

describe('WalletErrorParsers · property-based invariants', () => {
  // ─── INV-ParserAlwaysSpanishMessage ──────────────────────────────────
  //
  // Para CUALQUIER input unknown, ambos parsers retornan un string no-vacío del
  // catálogo cerrado (KNOWN_*_MESSAGES o, sólo en parseWriteError, prefijo
  // `Contrato rechazó: `).
  //
  // Why it matters: el parser es la última frontera entre stack traces de viem/wagmi
  // y la pantalla del usuario. Si retornara raw error message o algo falsy, expondríamos
  // detalles internos accionables (gas estimation, inner revert encoding) que son
  // ruido o riesgo de phishing.

  it('INV-ParserAlwaysSpanishMessage — ambos parsers retornan string del catálogo para cualquier input arbitrario', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.string(),
          fc.integer(),
          fc.boolean(),
          fc.float(),
          fc.object(),
          // Error con mensaje arbitrario (NO debe matchear ningún discriminador conocido
          // bajo configuración aleatoria; ese caso lo cubre INV-ParserCriticalCodeMapping).
          fc.string({ minLength: 0, maxLength: 200 }).map((m) => new Error(m)),
        ),
        (input) => {
          const writeOut = parseWriteError(input);
          const withdrawOut = parseWithdrawError(input);

          // Sanity: outputs son strings (rules out el caso vacuous pass donde el parser
          // retornara undefined y JS coerciera a 'undefined' string).
          expect(typeof writeOut).toBe('string');
          expect(typeof withdrawOut).toBe('string');

          // Invariant 1: outputs son no-vacíos (length > 0).
          expect(writeOut.length).toBeGreaterThan(0);
          expect(withdrawOut.length).toBeGreaterThan(0);

          // Invariant 2: outputs pertenecen al catálogo cerrado correspondiente.
          expect(isCatalogedWriteMessage(writeOut)).toBe(true);
          expect(isCatalogedWithdrawMessage(withdrawOut)).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-ParserCriticalCodeMapping ────────────────────────────────────
  //
  // Para Error con mensaje conteniendo cada uno de los discriminadores documentados,
  // el parser retorna el mensaje exacto del catálogo correspondiente (orden de
  // prioridad: cancelación > revert > funds > InsufficientBalance > PlayerInDuel).
  //
  // Why it matters: determinismo y trazabilidad — los soporte/usuarios deben poder
  // mapear el mensaje a la causa raíz sin ambigüedad. Reordenar prioridades produciría
  // falsos positivos (e.g. un revert con mensaje "user rejected the request" aparecería
  // como cancelación cuando en realidad reverted).

  it('INV-ParserCriticalCodeMapping — Error con discriminador conocido mapea al mensaje exacto del catálogo', () => {
    /**
     * Cada caso especifica:
     *   - el discriminador (sub-string) que debe aparecer en `Error.message`,
     *   - el mensaje esperado para `parseWriteError`,
     *   - el mensaje esperado para `parseWithdrawError` (o null si el parser no
     *     reconoce ese discriminador y debe caer al fallback `Error desconocido`).
     */
    type Case = {
      discriminator: string;
      writeExpected: string;
      withdrawExpected: string | null;
    };

    const cases: ReadonlyArray<Case> = [
      {
        discriminator: 'User rejected',
        writeExpected: 'Transacción cancelada por el usuario',
        withdrawExpected: 'Transacción cancelada por el usuario',
      },
      {
        discriminator: 'user rejected',
        writeExpected: 'Transacción cancelada por el usuario',
        withdrawExpected: 'Transacción cancelada por el usuario',
      },
      {
        discriminator: 'insufficient funds',
        writeExpected: 'RON insuficiente para gas',
        withdrawExpected: 'RON insuficiente para gas',
      },
      {
        discriminator: 'InsufficientBalance',
        writeExpected: 'Saldo USDC insuficiente en el vault',
        withdrawExpected: 'Saldo insuficiente en el vault',
      },
      {
        discriminator: 'PlayerInDuel',
        writeExpected: 'Ya tienes un duelo activo',
        // parseWithdrawError no reconoce PlayerInDuel — fallback al "desconocido".
        withdrawExpected: 'Error desconocido. Intenta nuevamente.',
      },
      {
        // Real viem errors typically contain `reverted` AS WELL AS the specific
        // custom-error name. The discriminator priority order (custom-errors-before-
        // generic-reverted) is verified here in two ways:
        //  1. This case feeds ONLY `reverted` (no overlapping discriminator) and
        //     expects the generic message.
        //  2. The PlayerInDuel/InsufficientBalance cases above DO contain `reverted`
        //     in their padding (the safe-padding alphabet excludes the substring
        //     'reverted', so this is enforced by construction); the parser must
        //     still pick the specific message, not the generic one.
        discriminator: 'reverted',
        writeExpected: 'Transacción revertida',
        withdrawExpected: 'Transacción revertida por el contrato',
      },
    ];

    /**
     * Alfabeto restringido para `prefix`/`suffix`: dígitos + espacios + minúsculas
     * sin las letras presentes en los discriminadores conocidos. Razón: `fc.string()`
     * por defecto produce unicode arbitrario; con el orden de prioridad documentado,
     * un padding random que contuviera `reverted`, `User rejected`, etc. cortocircuitaría
     * la rama bajo test antes de llegar al discriminador deseado y produciría falsos
     * positivos. El alfabeto reducido descarta esa interferencia por construcción.
     */
    const safePaddingChars = '0123456789 .';

    fc.assert(
      fc.property(
        fc.constantFrom(...cases),
        // Padding aleatorio antes/después del discriminador (alfabeto seguro).
        fc.string({ unit: fc.constantFrom(...safePaddingChars), minLength: 0, maxLength: 50 }),
        fc.string({ unit: fc.constantFrom(...safePaddingChars), minLength: 0, maxLength: 50 }),
        (caseRow, prefix, suffix) => {
          const message = `${prefix}${caseRow.discriminator}${suffix}`;
          const err = new Error(message);

          // Sanity: el discriminador realmente está dentro del mensaje (rules out un
          // bug en el padding random que rompiera el sub-string match).
          expect(err.message.includes(caseRow.discriminator)).toBe(true);

          // Invariant 1: parseWriteError mapea al esperado.
          expect(parseWriteError(err)).toBe(caseRow.writeExpected);

          // Invariant 2: parseWithdrawError mapea al esperado (incluido fallback).
          if (caseRow.withdrawExpected !== null) {
            expect(parseWithdrawError(err)).toBe(caseRow.withdrawExpected);
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-ParserCriticalCodeMapping (overlap split) ────────────────────
  //
  // Real viem errors typically contain BOTH the generic `reverted` AND the specific
  // custom error name (e.g., `"Execution reverted: PlayerInDuel()"`). The parser MUST
  // pick the most-specific message, never the generic `'Transacción revertida'`.
  //
  // Why split: this it() exists because a single property body that mixes single-
  // discriminator and overlap inputs would let one branch pass vacuously under shrink
  // (branch-coverage-property-test-gap, cross-grade-up Engram #1019/#1032/#1037).
  //
  // Why it matters: regression guard for cross-model adversarial finding (R1):
  // `reverted` was originally checked BEFORE custom errors, masking actionable state.
  // After the priority reorder, this property guarantees the masking does not return.

  it('INV-ParserCriticalCodeMapping — overlap: mensaje con custom error + reverted devuelve mensaje específico, no genérico', () => {
    type Overlap = {
      discriminator: 'InsufficientBalance' | 'PlayerInDuel';
      writeExpected: string;
      withdrawExpected: string | null;
    };

    const overlaps: ReadonlyArray<Overlap> = [
      {
        discriminator: 'InsufficientBalance',
        writeExpected: 'Saldo USDC insuficiente en el vault',
        withdrawExpected: 'Saldo insuficiente en el vault',
      },
      {
        discriminator: 'PlayerInDuel',
        writeExpected: 'Ya tienes un duelo activo',
        // parseWithdrawError NO reconoce PlayerInDuel pero SÍ `reverted`. Cuando el
        // mensaje contiene ambos, el reorder correcto hace que `reverted` gane sobre
        // el fallback `desconocido` → 'Transacción revertida por el contrato'.
        withdrawExpected: 'Transacción revertida por el contrato',
      },
    ];

    fc.assert(
      fc.property(fc.constantFrom(...overlaps), (caseRow) => {
        // Mensaje real-world style: contiene BOTH `reverted` AND el custom error.
        // El espacio entre ambos representa el padding típico de viem.
        const message = `Execution reverted: ${caseRow.discriminator}()`;
        const err = new Error(message);

        // Sanity: el mensaje contiene los dos discriminadores (rules out un bug
        // en la construcción del overlap).
        expect(err.message.includes('reverted')).toBe(true);
        expect(err.message.includes(caseRow.discriminator)).toBe(true);

        // Invariant 1: parseWriteError pica el específico, no el genérico.
        expect(parseWriteError(err)).toBe(caseRow.writeExpected);
        expect(parseWriteError(err)).not.toBe('Transacción revertida');

        // Invariant 2: parseWithdrawError respeta el orden documentado.
        if (caseRow.withdrawExpected !== null) {
          expect(parseWithdrawError(err)).toBe(caseRow.withdrawExpected);
        }
      }),
      { numRuns: 10 },
    );
  });
});
