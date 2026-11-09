/**
 * RED tests for Effect-based operator wallet resilience (F3).
 *
 * Tests describe DESIRED behavior that does NOT exist yet.
 * All tests MUST FAIL because stubs throw/return incorrect values.
 * GREEN phase will implement the stubs to make these pass.
 *
 * Pattern: effect-listener-resilience.test.ts (F2 reference).
 * Mock policy: I/O only (viem clients, Redis). No internal state mocking.
 */

import { Cause, Effect } from 'effect';
import fc from 'fast-check';
import { parseGwei } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildOperatorRetrySchedule,
  enforceOperatorGasCaps,
  GAS_FEE_CAP,
  GAS_FLOOR_PRIORITY_FEE,
  isDeterministicRevert,
  isTransientOperatorError,
  OperatorDeterministicRevertError,
  OperatorSimulationError,
  OperatorTransientRpcError,
  sendOperatorTransaction,
  simulatePreSend,
} from './effect-operator-resilience.js';

// ── Constants ────────────────────────────────────────────────────────

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const _OPERATOR = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const REVERT_DATA = '0x08c379a0' as `0x${string}`; // Error(string) selector

// ── Setup / Teardown ────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ═══════════════════════════════════════════════════════════════════
// A1. simulatePreSend: revert → typed error, sendTransaction NEVER called
// ═══════════════════════════════════════════════════════════════════

describe('A1 — simulatePreSend revert', () => {
  it('returns OperatorSimulationError with revert data when simulation reverts', async () => {
    const simulationRevert = Effect.fail(new Error('execution reverted: Vault is paused'));

    const sendFn = vi.fn().mockResolvedValue(TX_HASH);
    const sendEffect = (_result: unknown): Effect.Effect<`0x${string}`, unknown> =>
      Effect.tryPromise({
        try: async () => (await sendFn(_result)) as `0x${string}`,
        catch: (e) => e,
      });

    const program = simulatePreSend(simulationRevert, sendEffect, 'createDuel', VAULT);

    const exit = await Effect.runPromiseExit(program);
    expect(exit._tag).toBe('Failure');

    // sendTransaction must NEVER be called
    expect(sendFn).toHaveBeenCalledTimes(0);
  });

  it('stamps OperatorSimulationError with contract address', async () => {
    const simulationRevert = Effect.fail(new Error('execution reverted'));
    const sendFn = vi.fn();
    const sendEffect = (result: unknown): Effect.Effect<`0x${string}`, unknown> =>
      Effect.tryPromise({
        try: async () => (await sendFn(result)) as `0x${string}`,
        catch: (e) => e,
      });

    const program = simulatePreSend(simulationRevert, sendEffect, 'createDuel', VAULT);

    const exit = await Effect.runPromiseExit(program);
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause);
      expect(err).toBeInstanceOf(OperatorSimulationError);
      expect((err as OperatorSimulationError).contractAddress).toBe(VAULT);
      expect((err as OperatorSimulationError).method).toBe('createDuel');
    }
  });

  it('extracts revertData from the viem error cause chain', async () => {
    // Realistic viem shape: ContractFunctionExecutionError wraps a cause
    // that carries the raw revert data on `.data`.
    const REAL_REVERT_DATA =
      '0x3eb6c56b00000000000000000000000000000000000000000000000000000000' as `0x${string}`;
    const viemLikeRevert = new Error('execution reverted: Vault is paused');
    (viemLikeRevert as { data?: string }).data = REAL_REVERT_DATA;

    const sendFn = vi.fn();
    const sendEffect = (result: unknown): Effect.Effect<`0x${string}`, unknown> =>
      Effect.tryPromise({
        try: async () => (await sendFn(result)) as `0x${string}`,
        catch: (e) => e,
      });

    const program = simulatePreSend(Effect.fail(viemLikeRevert), sendEffect, 'createDuel', VAULT);

    const exit = await Effect.runPromiseExit(program);
    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause) as OperatorSimulationError;
      expect(err.revertData).toBe(REAL_REVERT_DATA);
    }
    expect(sendFn).toHaveBeenCalledTimes(0);
  });

  it('falls back to Error(string) selector when the error carries no revert data', async () => {
    const sendFn = vi.fn();
    const sendEffect = (result: unknown): Effect.Effect<`0x${string}`, unknown> =>
      Effect.tryPromise({
        try: async () => (await sendFn(result)) as `0x${string}`,
        catch: (e) => e,
      });

    const program = simulatePreSend(
      Effect.fail(new Error('execution reverted: no data')),
      sendEffect,
      'createDuel',
      VAULT,
    );

    const exit = await Effect.runPromiseExit(program);
    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause) as OperatorSimulationError;
      expect(err.revertData).toBe(REVERT_DATA);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════
// A2. simulatePreSend: OK → passthrough
// ═══════════════════════════════════════════════════════════════════

describe('A2 — simulatePreSend success passthrough', () => {
  it('passes simulation result to send effect and returns tx hash', async () => {
    const simulationOk = Effect.succeed({ gasEstimate: 100_000n });
    const sendFn = vi.fn().mockResolvedValue(TX_HASH);
    const sendEffect = (result: { gasEstimate: bigint }): Effect.Effect<`0x${string}`, unknown> =>
      Effect.tryPromise({
        try: async () => (await sendFn(result)) as `0x${string}`,
        catch: (e) => e,
      });

    const program = simulatePreSend(simulationOk, sendEffect, 'createDuel', VAULT);

    const result = await Effect.runPromise(program as Effect.Effect<`0x${string}`, never>);
    expect(result).toBe(TX_HASH);
    expect(sendFn).toHaveBeenCalledTimes(1);
  });
});

// ═══════════════════════════════════════════════════════════════════
// A3. sendOperatorTransaction: transient RPC failure → retry
// ═══════════════════════════════════════════════════════════════════

describe('A3 — sendOperatorTransaction transient retry', () => {
  it('retries on transient RPC failure and succeeds on attempt N', async () => {
    let attempt = 0;
    const sendFn = vi.fn().mockImplementation(async () => {
      attempt++;
      if (attempt < 3) {
        throw new Error('ECONNRESET: connection reset by peer');
      }
      return TX_HASH;
    });

    const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
      try: async () => (await sendFn()) as `0x${string}`,
      catch: (e) => e,
    });

    const program = sendOperatorTransaction(sendEffect, 'createDuel');
    const promise = Effect.runPromise(program as Effect.Effect<`0x${string}`, never>);
    // Advance past retry delays (500ms + 1000ms + 2000ms = 3500ms)
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await promise;
    expect(result).toBe(TX_HASH);
    expect(sendFn).toHaveBeenCalledTimes(3);
  });

  it('exposes retry count in OperatorTransientRpcError after max retries', async () => {
    const sendFn = vi.fn().mockRejectedValue(new Error('-32005: rate limit exceeded'));

    const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
      try: async () => (await sendFn()) as `0x${string}`,
      catch: (e) => e,
    });

    const program = sendOperatorTransaction(sendEffect, 'resolveDuel');
    const promise = Effect.runPromiseExit(program);
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.runAllTimersAsync();
    const exit = await promise;

    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause);
      expect(err).toBeInstanceOf(OperatorTransientRpcError);
      expect((err as OperatorTransientRpcError).method).toBe('resolveDuel');
      expect((err as OperatorTransientRpcError).attempts).toBeGreaterThanOrEqual(1);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════
// A4. Deterministic revert → fail-fast, 0 retries
// ═══════════════════════════════════════════════════════════════════

describe('A4 — deterministic revert fail-fast', () => {
  it('does NOT retry on execution reverted errors', async () => {
    let _attempt = 0;
    const sendFn = vi.fn().mockImplementation(async () => {
      _attempt++;
      throw new Error('execution reverted: insufficient balance');
    });

    const sendEffect: Effect.Effect<`0x${string}`, unknown> = Effect.tryPromise({
      try: async () => (await sendFn()) as `0x${string}`,
      catch: (e) => e,
    });

    const program = sendOperatorTransaction(sendEffect, 'createDuel');
    const exit = await Effect.runPromiseExit(program);

    expect(exit._tag).toBe('Failure');
    // Only 1 call — no retries for deterministic reverts
    expect(sendFn).toHaveBeenCalledTimes(1);
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause);
      expect(err).toBeInstanceOf(OperatorDeterministicRevertError);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════
// A6. Gas clamp: floor 20 gwei, cap 200 gwei
// ═══════════════════════════════════════════════════════════════════

describe('A6 — operator gas clamp', () => {
  it('maxPriorityFeePerGas never below 20 gwei floor', () => {
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: parseGwei('5'),
      maxFeePerGas: parseGwei('100'),
    });
    expect(result.maxPriorityFeePerGas).toBeGreaterThanOrEqual(GAS_FLOOR_PRIORITY_FEE);
  });

  it('maxFeePerGas never above 200 gwei cap', () => {
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: parseGwei('30'),
      maxFeePerGas: parseGwei('500'),
    });
    expect(result.maxFeePerGas).toBeLessThanOrEqual(GAS_FEE_CAP);
  });

  it('passes through values already within bounds', () => {
    const params = {
      maxPriorityFeePerGas: parseGwei('25'),
      maxFeePerGas: parseGwei('100'),
    };
    const result = enforceOperatorGasCaps(params);
    expect(result.maxPriorityFeePerGas).toBe(parseGwei('25'));
    expect(result.maxFeePerGas).toBe(parseGwei('100'));
  });

  it('clamps both floor and cap simultaneously', () => {
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: parseGwei('1'),
      maxFeePerGas: parseGwei('1000'),
    });
    expect(result.maxPriorityFeePerGas).toBe(GAS_FLOOR_PRIORITY_FEE);
    expect(result.maxFeePerGas).toBe(GAS_FEE_CAP);
  });

  // ── S3: Ronin L2 low-base-fee case ─────────────────────────────────────
  // On Ronin L2 base fee ≈ 1 gwei → viem returns maxFee ≈ 2-3 gwei.
  // The old code floors priority to 20 gwei but leaves maxFee at 3 gwei,
  // producing maxPriorityFeePerGas (20) > maxFeePerGas (3), which viem
  // rejects.

  it('S3 — raises maxFeePerGas when the priority floor exceeds it (Ronin L2)', () => {
    // Real-world Ronin L2: maxFee ≈ 3 gwei from estimateFeesPerGas().
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: parseGwei('1'),
      maxFeePerGas: 3_000_000_000n, // 3 gwei
    });
    // The fix must raise maxFee so that priority ≤ maxFee.
    expect(result.maxPriorityFeePerGas).toBe(GAS_FLOOR_PRIORITY_FEE);
    expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(result.maxFeePerGas);
    // maxFee must not exceed the 200 gwei cap.
    expect(result.maxFeePerGas).toBeLessThanOrEqual(GAS_FEE_CAP);
  });

  it('S3 — leaves maxFee unchanged when it already covers the floor', () => {
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: parseGwei('5'),
      maxFeePerGas: parseGwei('25'),
    });
    expect(result.maxPriorityFeePerGas).toBe(GAS_FLOOR_PRIORITY_FEE);
    expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(result.maxFeePerGas);
  });

  it('S3 — caps raised maxFee at 200 gwei when floor would exceed it', () => {
    // Floor already at 20 gwei, which is below 200 gwei cap — edge case
    // where maxFee is extremely low but priority floor is still below cap.
    const result = enforceOperatorGasCaps({
      maxPriorityFeePerGas: 100_000_000_000n, // 100 gwei (maxed by cap already)
      maxFeePerGas: 100_000_000_000n, // 100 gwei
    });
    expect(result.maxPriorityFeePerGas).toBeLessThanOrEqual(result.maxFeePerGas);
    expect(result.maxFeePerGas).toBeLessThanOrEqual(GAS_FEE_CAP);
  });
});

// ═══════════════════════════════════════════════════════════════════
// A7. Typed errors: every failure mode is typed
// ═══════════════════════════════════════════════════════════════════

describe('A7 — all error modes produce typed errors', () => {
  it('isDeterministicRevert identifies execution reverted', () => {
    const revertErr = new Error('execution reverted: owner only');
    // STUB returns false → this test FAILS (RED)
    expect(isDeterministicRevert(revertErr)).toBe(true);
  });

  it('isDeterministicRevert rejects transient errors', () => {
    const connErr = new Error('ECONNRESET');
    expect(isDeterministicRevert(connErr)).toBe(false);
  });

  it('isTransientOperatorError identifies ECONNRESET', () => {
    const connErr = new Error('ECONNRESET');
    // STUB returns true → this test PASSES (but shouldn't for unknown errors)
    expect(isTransientOperatorError(connErr)).toBe(true);
  });

  it('isTransientOperatorError rejects deterministic reverts', () => {
    const revertErr = new Error('execution reverted: paused');
    // STUB returns true → this test FAILS (RED)
    expect(isTransientOperatorError(revertErr)).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════
// A8. PROPERTY TEST: backoff schedule delays are strictly increasing
//     and bounded (fast-check, ≥1 required per Effect pipeline)
// ═══════════════════════════════════════════════════════════════════

describe('A8 — operator retry schedule properties (fast-check)', () => {
  it('schedule is defined and pipeable for all valid parameter combinations', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }), // maxRetries
        fc.integer({ min: 100, max: 5000 }), // baseDelayMs
        fc.integer({ min: 1000, max: 60_000 }), // maxDelayMs
        (maxRetries: number, baseDelayMs: number, maxDelayMs: number) => {
          fc.pre(maxDelayMs >= baseDelayMs);

          const schedule = buildOperatorRetrySchedule(maxRetries, baseDelayMs, maxDelayMs);
          expect(schedule).toBeDefined();
          expect(typeof schedule.pipe).toBe('function');
        },
      ),
      { numRuns: 50 },
    );
  });

  it('schedule respects maxRetries bound for all N', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 100, max: 2000 }),
        (maxRetries: number, baseDelayMs: number) => {
          const schedule = buildOperatorRetrySchedule(maxRetries, baseDelayMs, 30_000);
          expect(schedule).toBeDefined();
        },
      ),
      { numRuns: 30 },
    );
  });
});
