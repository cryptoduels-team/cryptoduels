/**
 * Property-based invariants for WalletErrorParsers — §1 of `docs/WALLET-CONSTITUTION.md`.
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
    ];

    fc.assert(
      fc.property(
        fc.constantFrom(...cases),
        // Padding aleatorio antes/después del discriminador para verificar que el
        // matcher es por sub-string, no por igualdad estricta.
        fc.string({ minLength: 0, maxLength: 50 }),
        fc.string({ minLength: 0, maxLength: 50 }),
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
});
