/**
 * `parseIntentError` behaviour.
 *
 * It had no test of its own: consumers mock it, so the cause-chain walk — the
 * reason the function exists — was never executed by anything. These cases drive
 * the real walk, including the viem shape where the revert reason sits in a
 * wrapped `cause`.
 */

import { describe, expect, it } from 'vitest';
import { parseIntentError } from './errors';

/** Reproduces viem's ContractFunctionExecutionError wrapping a revert. */
function wrapped(message: string, inner: string): Error {
  const outer = new Error(message) as Error & { cause?: unknown };
  outer.cause = new Error(inner);
  return outer;
}

describe('parseIntentError', () => {
  it('PE.1 — reads the revert reason from a wrapped cause, not the outer message', () => {
    const err = wrapped(
      'An unknown RPC error occurred.',
      "execution reverted: custom error 'InsufficientBalance(0, 1000000)'",
    );
    expect(parseIntentError(err)).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('PE.2 — a user rejection wins over any revert text', () => {
    const err = wrapped('An unknown RPC error occurred.', 'User rejected the request.');
    expect(parseIntentError(err)).toBe('Transacción cancelada.');
  });

  it('PE.3 — an unmapped revert says the transaction was rejected', () => {
    expect(parseIntentError(new Error('execution reverted'))).toBe(
      'La transacción fue rechazada. Inténtalo de nuevo.',
    );
  });

  it('PE.4 — a non-Error value falls back to the generic failure message', () => {
    expect(parseIntentError('boom')).toBe('La transacción falló. Inténtalo de nuevo.');
    expect(parseIntentError(undefined)).toBe('La transacción falló. Inténtalo de nuevo.');
  });

  it('PE.5 — a self-referencing cause chain terminates', () => {
    // `Error.cause` is typed `unknown`, so nothing in the type system forbids a
    // cycle. An unbounded walk would hang the render on a user-facing path.
    const loop: Error & { cause?: unknown } = new Error('An unknown RPC error occurred.');
    loop.cause = loop;
    expect(parseIntentError(loop)).toBe('La transacción falló. Inténtalo de nuevo.');
  });

  it('PE.6 — the two errors this flow can surface are mapped', () => {
    expect(parseIntentError(new Error('execution reverted: custom error ZeroAmount()'))).toBe(
      'No se puede jugar con una apuesta de cero. Elige un nivel.',
    );
    expect(
      parseIntentError(new Error('execution reverted: custom error InvalidGameType(99)')),
    ).toBe('Tipo de juego no válido. Elige otro.');
  });
});
