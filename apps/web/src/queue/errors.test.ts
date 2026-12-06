/**
 * `parseQueueError` behaviour.
 *
 * Ported from the old `duel-intent/errors.test.ts` and adapted for the new
 * queue error names. Every test asserts the exact Spanish string the consumer
 * receives — the mapping is the only reason the function exists.
 */

import { describe, expect, it } from 'vitest';
import { CREATE_DUEL_TX_SENT_MESSAGE, parseQueueError, QUEUE_TX_SENT_MESSAGE } from './errors';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Reproduces viem's ContractFunctionExecutionError wrapping a revert. */
function wrapped(message: string, inner: string): Error {
  const outer = new Error(message) as Error & { cause?: unknown };
  outer.cause = new Error(inner);
  return outer;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('parseQueueError', () => {
  it('QE.1 — reads the revert reason from a wrapped cause, not the outer message', () => {
    const err = wrapped(
      'An unknown RPC error occurred.',
      "execution reverted: custom error 'InsufficientBalance(0, 1000000)'",
    );
    expect(parseQueueError(err)).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('QE.2 — a user rejection wins over any revert text', () => {
    const err = wrapped('An unknown RPC error occurred.', 'User rejected the request.');
    expect(parseQueueError(err)).toBe('Transacción cancelada.');
  });

  it('QE.3 — an unmapped revert says the execution failed on-chain', () => {
    expect(parseQueueError(new Error('execution reverted'))).toBe(
      'Error en la ejecución on-chain. Inténtalo de nuevo.',
    );
  });

  it('QE.4 — a non-Error value falls back to the generic failure message', () => {
    expect(parseQueueError('boom')).toBe('La transacción falló. Inténtalo de nuevo.');
    expect(parseQueueError(undefined)).toBe('La transacción falló. Inténtalo de nuevo.');
    expect(parseQueueError(null)).toBe('La transacción falló. Inténtalo de nuevo.');
  });

  it('QE.19 — a stale-nonce RPC rejection maps to the retryable sync message, not a revert', () => {
    // Prod/e2e evidence (PR #1814): the bridge's sendTransaction against the
    // load-balanced Saigon RPC rejected with 'Nonce provided for the
    // transaction is lower than the current nonce' — the tx never left the
    // wallet, so the wording must point at retry, not at a failed tx.
    const err = wrapped(
      'An unknown RPC error occurred.',
      'Nonce provided for the transaction is lower than the current nonce of the account.',
    );
    expect(parseQueueError(err)).toBe(
      'La red está sincronizando el estado de tu cuenta. Espera unos segundos e inténtalo de nuevo.',
    );
  });

  it('QE.5 — a self-referencing cause chain terminates', () => {
    const loop: Error & { cause?: unknown } = new Error('An unknown RPC error occurred.');
    loop.cause = loop;
    expect(parseQueueError(loop)).toBe('La transacción falló. Inténtalo de nuevo.');
  });

  // ── Queue-specific error mappings ────────────────────────────────────────

  it('QE.6 — AlreadyQueued is mapped', () => {
    expect(parseQueueError(new Error("execution reverted: custom error 'AlreadyQueued()'"))).toBe(
      'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.',
    );
  });

  it('QE.7 — InsufficientBalance is mapped', () => {
    expect(
      parseQueueError(new Error("execution reverted: custom error 'InsufficientBalance()'")),
    ).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('QE.8 — PlayerInDuel is mapped', () => {
    expect(parseQueueError(new Error("execution reverted: custom error 'PlayerInDuel()'"))).toBe(
      'Ya tienes un duelo activo.',
    );
  });

  it('QE.9 — TierNotActive is mapped', () => {
    expect(parseQueueError(new Error("execution reverted: custom error 'TierNotActive()'"))).toBe(
      'Este nivel está desactivado ahora mismo.',
    );
  });

  it('QE.10 — EnforcedPause is mapped', () => {
    expect(parseQueueError(new Error("execution reverted: custom error 'EnforcedPause()'"))).toBe(
      'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.',
    );
  });

  it('QE.11 — NotReady is mapped to the auto-requeue copy (auto-commit-flow S6)', () => {
    expect(parseQueueError(new Error("execution reverted: custom error 'NotReady()'"))).toBe(
      'La entrada de alguno de los dos jugadores ya expiró. Se re-encolará automáticamente — no tienes que hacer nada.',
    );
  });

  it('QE.20 — QueueAmountMismatch is mapped to the auto-requeue copy', () => {
    expect(parseQueueError(new Error("custom error 'QueueAmountMismatch(0x1, 0x2)'"))).toBe(
      'El nivel de la apuesta ya no coincide. Se re-encolará automáticamente — no tienes que hacer nada.',
    );
  });

  it('QE.12 — InvalidGameType is mapped', () => {
    expect(
      parseQueueError(new Error("execution reverted: custom error 'InvalidGameType(99)'")),
    ).toBe('Tipo de juego no válido. Elige otro.');
  });

  // ── Cause chain — multi-link ────────────────────────────────────────────

  it('QE.13 — a multi-level cause chain is walked until a mapped error is found', () => {
    const outer = new Error('RPC call failed');
    const mid = new Error('Contract execution error');
    const inner = new Error("execution reverted: custom error 'PlayerInDuel()'");
    mid.cause = inner;
    outer.cause = mid;
    expect(parseQueueError(outer)).toBe('Ya tienes un duelo activo.');
  });

  it('QE.14 — user rejection deep in the chain wins', () => {
    const outer = new Error('RPC call failed');
    const mid = new Error('Contract execution error');
    const inner = new Error('User rejected the request');
    mid.cause = inner;
    outer.cause = mid;
    expect(parseQueueError(outer)).toBe('Transacción cancelada.');
  });

  // ── Edge: cause chain exhaustion ────────────────────────────────────────

  it('QE.15 — a long cause chain does not hang (max 32 iterations)', () => {
    let current: Error & { cause?: unknown } = new Error('leaf');
    for (let i = 0; i < 64; i++) {
      const prev = current;
      current = new Error(`wrapper-${i}`);
      current.cause = prev;
    }
    // Should not hang and should fall through to generic
    expect(parseQueueError(current)).toBe('La transacción falló. Inténtalo de nuevo.');
  });

  // ── "Tx sent" messages ─────────────────────────────────────────────────

  it('QE.16 — the "sent" messages point to the explorer and never offer a retry', () => {
    // A retry reverts when the write confirmed on-chain (the fee was paid),
    // so these messages must never read "Inténtalo de nuevo".
    for (const message of [QUEUE_TX_SENT_MESSAGE, CREATE_DUEL_TX_SENT_MESSAGE]) {
      expect(message).toContain('explorador');
      expect(message).not.toContain('Inténtalo');
    }
  });
});
