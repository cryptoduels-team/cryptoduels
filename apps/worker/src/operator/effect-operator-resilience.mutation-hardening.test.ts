/**
 * Mutation hardening tests for effect-operator-resilience.ts.
 *
 * Targets survived/NoCoverage mutants from Stryker run (F3):
 * - isDeterministicRevert: ContractFunctionExecutionError name check, non-Error fallback
 * - isTransientOperatorError: non-Error fallback, deterministic guard
 * - simulatePreSend: non-revert error passthrough, ContractFunctionExecutionError
 * - extractRevertData: startsWith vs endsWith, revertData extraction
 * - sendOperatorTransaction: TimeoutError block, non-Error fallback
 */

import { Cause, Effect } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import {
  extractRevertData,
  isDeterministicRevert,
  isTransientOperatorError,
  OperatorDeterministicRevertError,
  OperatorSimulationError,
  OperatorTimeoutError,
  OperatorTransientRpcError,
  sendOperatorTransaction,
  simulatePreSend,
} from './effect-operator-resilience.js';

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;

describe('Mutation hardening: effect-operator-resilience', () => {
  // ── isDeterministicRevert ──────────────────────────────────────────

  describe('isDeterministicRevert', () => {
    it('identifies errors with ContractFunctionExecutionError name even without pattern match', () => {
      // This error's message does NOT contain any DETERMINISTIC_PATTERNS.
      // The only way isDeterministicRevert returns true is via the name check on line 61.
      const err = new Error('some error');
      err.name = 'ContractFunctionExecutionError';
      expect(isDeterministicRevert(err)).toBe(true);
    });

    it('rejects non-Error values (e.g. strings, plain objects)', () => {
      expect(isDeterministicRevert('not an error')).toBe(false);
      expect(isDeterministicRevert(42)).toBe(false);
      expect(isDeterministicRevert(null)).toBe(false);
      expect(isDeterministicRevert(undefined)).toBe(false);
    });

    it('rejects Error with unrelated name and no pattern match', () => {
      const err = new Error('some random error');
      err.name = 'SomeOtherError';
      expect(isDeterministicRevert(err)).toBe(false);
    });
  });

  // ── isTransientOperatorError ───────────────────────────────────────

  describe('isTransientOperatorError', () => {
    it('rejects non-Error values even with transient-like message', () => {
      // Plain object with 'ETIMEDOUT' in message — should NOT be classified as transient
      const obj = { message: 'ETIMEDOUT' };
      expect(isTransientOperatorError(obj)).toBe(false);
    });

    it('rejects non-Error values without transient patterns', () => {
      expect(isTransientOperatorError({ message: 'something' })).toBe(false);
    });

    it('rejects deterministic reverts (guard clause)', () => {
      const revertErr = new Error('execution reverted: paused');
      expect(isTransientOperatorError(revertErr)).toBe(false);
    });
  });

  // ── extractRevertData ──────────────────────────────────────────────

  describe('extractRevertData', () => {
    it('extracts revertData from error.revertData field', () => {
      const err = new Error('revert');
      (err as { revertData?: string }).revertData = '0xdeadbeef';
      expect(extractRevertData(err)).toBe('0xdeadbeef');
    });

    it('extracts data from error.data field', () => {
      const err = new Error('revert');
      (err as { data?: string }).data = '0xcafebabe';
      expect(extractRevertData(err)).toBe('0xcafebabe');
    });

    it('falls back to FALLBACK_REVERT_DATA when no data found', () => {
      const err = new Error('revert with no data');
      expect(extractRevertData(err)).toBe('0x08c379a0');
    });

    it('rejects revertData that does not start with 0x', () => {
      const err = new Error('revert');
      (err as { revertData?: string }).revertData = 'deadbeef';
      expect(extractRevertData(err)).toBe('0x08c379a0');
    });
  });

  // ── simulatePreSend ────────────────────────────────────────────────

  describe('simulatePreSend', () => {
    it('revert produces OperatorSimulationError (not raw Error)', async () => {
      const simulationRevert = Effect.fail(new Error('execution reverted: Vault is paused'));
      const sendFn = vi.fn();
      const sendEffect = (r: unknown): Effect.Effect<`0x${string}`, unknown> =>
        Effect.tryPromise({ try: async () => (await sendFn(r)) as `0x${string}`, catch: (e) => e });

      const program = simulatePreSend(simulationRevert, sendEffect, 'createDuel', VAULT);

      const exit = await Effect.runPromiseExit(program);
      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        // Critical assertion: must be OperatorSimulationError, not raw Error
        expect(err).toBeInstanceOf(OperatorSimulationError);
        expect((err as OperatorSimulationError).method).toBe('createDuel');
        expect((err as OperatorSimulationError).contractAddress).toBe(VAULT);
      }
      expect(sendFn).not.toHaveBeenCalled();
    });

    it('non-revert error is NOT caught as OperatorSimulationError', async () => {
      // Error without any revert patterns or ContractFunctionExecutionError name
      const nonRevertError = new Error('connection reset');
      const sendFn = vi.fn();
      const sendEffect = (r: unknown): Effect.Effect<`0x${string}`, unknown> =>
        Effect.tryPromise({ try: async () => (await sendFn(r)) as `0x${string}`, catch: (e) => e });

      const program = simulatePreSend(Effect.fail(nonRevertError), sendEffect, 'createDuel', VAULT);

      const exit = await Effect.runPromiseExit(program);
      // Should fail but NOT as OperatorSimulationError
      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        // The raw error should propagate, not OperatorSimulationError
        expect((err as Error).message).toBe('connection reset');
      }
      expect(sendFn).not.toHaveBeenCalled();
    });

    it('ContractFunctionExecutionError without revert data produces fallback revertData', async () => {
      const revertErr = new Error('Contract execution failed');
      revertErr.name = 'ContractFunctionExecutionError';
      // No .data or .revertData property

      const sendFn = vi.fn();
      const sendEffect = (r: unknown): Effect.Effect<`0x${string}`, unknown> =>
        Effect.tryPromise({ try: async () => (await sendFn(r)) as `0x${string}`, catch: (e) => e });

      const program = simulatePreSend(Effect.fail(revertErr), sendEffect, 'createDuel', VAULT);

      const exit = await Effect.runPromiseExit(program);
      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        // Must be OperatorSimulationError — catches the name-check mutation
        expect(err).toBeInstanceOf(OperatorSimulationError);
        const simErr = err as OperatorSimulationError;
        expect(simErr.revertData).toBe('0x08c379a0');
        expect(simErr.contractAddress).toBe(VAULT);
      }
      expect(sendFn).not.toHaveBeenCalled();
    });

    it('error with revertData property extracts it correctly', async () => {
      const revertErr = new Error('execution reverted');
      (revertErr as { revertData?: string }).revertData = '0x12345678';

      const sendFn = vi.fn();
      const sendEffect = (r: unknown): Effect.Effect<`0x${string}`, unknown> =>
        Effect.tryPromise({ try: async () => (await sendFn(r)) as `0x${string}`, catch: (e) => e });

      const program = simulatePreSend(Effect.fail(revertErr), sendEffect, 'createDuel', VAULT);

      const exit = await Effect.runPromiseExit(program);
      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause) as { revertData?: string };
        expect(err.revertData).toBe('0x12345678');
      }
    });
  });

  // ── sendOperatorTransaction ────────────────────────────────────────

  describe('sendOperatorTransaction', () => {
    it('non-Error throw produces OperatorTransientRpcError with stringified cause', async () => {
      vi.useFakeTimers();
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const sendFn = vi.fn().mockImplementation(async () => {
        throw 'string error'; // eslint-disable-line no-throw-literal
      });

      const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
        try: async () => (await sendFn()) as `0x${string}`,
        catch: (e) => e,
      });

      const program = sendOperatorTransaction(sendEffect, 'createDuel');
      const promise = Effect.runPromiseExit(program);
      await vi.advanceTimersByTimeAsync(5_000);
      const exit = await promise;

      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        expect(err).toBeInstanceOf(OperatorTransientRpcError);
        expect((err as OperatorTransientRpcError).method).toBe('createDuel');
        expect((err as OperatorTransientRpcError).cause).toContain('string error');
      }
      // Verify retry logging happened
      expect(errorSpy).toHaveBeenCalledWith(
        'operator:retry_attempt',
        expect.objectContaining({
          method: 'createDuel',
        }),
      );
      errorSpy.mockRestore();
      vi.useRealTimers();
    });

    it('deterministic revert produces OperatorDeterministicRevertError (not retried)', async () => {
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const sendFn = vi.fn().mockRejectedValue(new Error('execution reverted: paused'));

      const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
        try: async () => (await sendFn()) as `0x${string}`,
        catch: (e) => e,
      });

      const program = sendOperatorTransaction(sendEffect, 'createDuel');
      const exit = await Effect.runPromiseExit(program);

      expect(exit._tag).toBe('Failure');
      // Only 1 call — deterministic reverts are NOT retried
      expect(sendFn).toHaveBeenCalledTimes(1);
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        expect(err).toBeInstanceOf(OperatorDeterministicRevertError);
      }
      // Verify retry logging happened (even for single attempt)
      expect(errorSpy).toHaveBeenCalledWith(
        'operator:retry_attempt',
        expect.objectContaining({
          method: 'createDuel',
        }),
      );
      errorSpy.mockRestore();
    });

    it('does not misclassify a forged `_tag: "TimeoutError"` as OperatorTimeoutError', async () => {
      // The classification must use the public `Cause.isTimeoutError` brand check.
      // Duck-typing the private `_tag` turned ANY object shaped
      // { _tag: 'TimeoutError' } into an OperatorTimeoutError, hiding real transient RPC
      // failures behind a timeout classification on the fund-moving operator path.
      vi.useFakeTimers();
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const forged = Object.assign(new Error('forged tag'), { _tag: 'TimeoutError' });
      const sendFn = vi.fn().mockImplementation(async () => {
        throw forged;
      });

      const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
        try: async () => (await sendFn()) as `0x${string}`,
        catch: (e) => e,
      });

      const program = sendOperatorTransaction(sendEffect, 'createDuel');
      const promise = Effect.runPromiseExit(program);
      await vi.advanceTimersByTimeAsync(20_000);
      const exit = await promise;

      expect(exit._tag).toBe('Failure');
      if (exit._tag === 'Failure') {
        const err = Cause.squash(exit.cause);
        expect(err).not.toBeInstanceOf(OperatorTimeoutError);
        expect(err).toBeInstanceOf(OperatorTransientRpcError);
      }
      errorSpy.mockRestore();
      vi.useRealTimers();
    });
  });
});
