/**
 * Effect-based operator wallet resilience — pure primitives, no I/O.
 *
 * F3 of ADR 0009. Same pattern as effect-listener-resilience.ts (F2):
 * Plain functions + typed errors + Effect Schedule.
 *
 * This module is the TEST-ONLY seam: pure Effect combinators that callers
 * wire into NonceQueue.sync(), VolumeCap, BalanceMonitor, and clients.ts.
 * No Side effects, no WeakMap CB (operator wallet has no CB — writes are
 * sequential via NonceQueue).
 *
 * @module effect-operator-resilience
 */
import { Cause, Data, Duration, Effect, Schedule } from 'effect';
import { parseGwei } from 'viem';
import { enforceGasCaps, type GasParams } from './rbf.js';

// ── Typed errors ─────────────────────────────────────────────────────

export class OperatorSimulationError extends Data.TaggedError('OperatorSimulationError')<{
  readonly method: string;
  readonly revertData: `0x${string}`;
  readonly contractAddress: `0x${string}`;
}> {}

export class OperatorTransientRpcError extends Data.TaggedError('OperatorTransientRpcError')<{
  readonly method: string;
  readonly cause?: string;
  readonly attempts: number;
}> {}

export class OperatorTimeoutError extends Data.TaggedError('OperatorTimeoutError')<{
  readonly method: string;
  readonly timeoutMs: number;
  readonly attempts: number;
}> {}

export class OperatorDeterministicRevertError extends Data.TaggedError('OperatorDeterministicRevertError')<{
  readonly method: string;
  readonly revertData: `0x${string}`;
}> {}

// ── Constants ────────────────────────────────────────────────────────

export const GAS_FLOOR_PRIORITY_FEE = parseGwei('20');
export const GAS_FEE_CAP = parseGwei('200');
export const DEFAULT_OPERATOR_RETRY_MAX = 3;
export const DEFAULT_OPERATOR_RETRY_BASE_MS = 500;
export const DEFAULT_OPERATOR_RETRY_MAX_MS = 10_000;
export const DEFAULT_OPERATOR_TIMEOUT_MS = 15_000;

// ── Retry schedule ──────────────────────────────────────────────────

/**
 * Build an exponential backoff schedule for operator RPC retries.
 * Stubs: returns a dummy schedule — GREEN will implement properly.
 */
export function buildOperatorRetrySchedule(
  _maxRetries: number,
  _baseDelayMs: number,
  _maxDelayMs: number,
): Schedule.Schedule<unknown> {
  // STUB: return a pass-through schedule (no retries)
  // GREEN: implement exponential backoff + jitter
  return Schedule.forever;
}

// ── Timeout wrapper ────────────────────────────────────────────────

/**
 * Wrap an Effect with a timeout. Stubs: no timeout enforcement.
 * GREEN: implement Effect.timeout + typed error mapping.
 */
export function withOperatorTimeout<T>(
  operation: Effect.Effect<T, unknown>,
  timeoutMs: number,
  operationName: string,
): Effect.Effect<T, OperatorTimeoutError | unknown> {
  // STUB: pass-through (no timeout — tests will hang and fail)
  return operation;
}

// ── Gas clamp ──────────────────────────────────────────────────────

/**
 * Enforce Ronin-specific gas floors and caps on operator tx params.
 * Floors: maxPriorityFeePerGas >= 20 gwei (Ronin L2 dropped below).
 * Caps: maxFeePerGas <= 200 gwei (EIP-1559 sanity).
 */
export function enforceOperatorGasCaps(params: GasParams): GasParams {
  // STUB: delegates to rbf.enforceGasCaps but does NOT enforce floor
  // GREEN: clamp maxPriorityFeePerGas to max(params, GAS_FLOOR_PRIORITY_FEE)
  return enforceGasCaps(params);
}

// ── Error classification ────────────────────────────────────────────

/**
 * Check if an error is a deterministic revert (should NOT be retried).
 * Stubs: always returns false (treats everything as transient).
 * GREEN: detect execution reverted / call exception patterns.
 */
export function isDeterministicRevert(_error: unknown): boolean {
  // STUB: always false — every error retried (wrong)
  return false;
}

/**
 * Check if an error is transient and retryable.
 * Stubs: always returns true.
 * GREEN: classify RPC errors properly.
 */
export function isTransientOperatorError(_error: unknown): boolean {
  // STUB: always true — even deterministic reverts get retried (wrong)
  return true;
}

// ── Simulate pre-send ──────────────────────────────────────────────

/**
 * Simulate a contract call before sending the real transaction.
 * If simulation reverts → OperatorSimulationError (0 gas burned).
 * If simulation passes → passthrough to the send effect.
 *
 * Stubs: always passes through (never detects reverts).
 * GREEN: run simulation, detect revert, return typed error.
 */
export function simulatePreSend<T>(
  _simulateEffect: Effect.Effect<T, unknown>,
  _sendEffect: (result: T) => Effect.Effect<`0x${string}`, unknown>,
  _method: string,
  _contractAddress: `0x${string}`,
): Effect.Effect<`0x${string}`, OperatorSimulationError | unknown> {
  // STUB: ignore simulation, always "succeed"
  // GREEN: run simulateEffect, on revert return OperatorSimulationError
  return Effect.fail(new Error('NotYetImplemented: simulatePreSend'));
}

/**
 * Send an operator transaction with retry for transient failures.
 * Deterministic reverts fail-fast (0 retries).
 *
 * Stubs: always fails.
 * GREEN: Effect.retry with isTransientOperatorError guard + timeout.
 */
export function sendOperatorTransaction(
  _sendEffect: Effect.Effect<`0x${string}`, unknown>,
  _method: string,
): Effect.Effect<`0x${string}`, OperatorTransientRpcError | OperatorDeterministicRevertError | OperatorTimeoutError | unknown> {
  // STUB: always fail
  return Effect.fail(new Error('NotYetImplemented: sendOperatorTransaction'));
}
