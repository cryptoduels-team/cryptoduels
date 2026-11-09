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
import { effectLogError } from '../infra/effect-logger.js';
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

export class OperatorDeterministicRevertError extends Data.TaggedError(
  'OperatorDeterministicRevertError',
)<{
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

// ── Error classification ────────────────────────────────────────────

const DETERMINISTIC_PATTERNS = [
  'execution reverted',
  'call revert exception',
  'insufficient funds',
];

export function isDeterministicRevert(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (DETERMINISTIC_PATTERNS.some((p) => msg.includes(p))) return true;
    if (error.name === 'ContractFunctionExecutionError') return true;
  }
  return false;
}

const TRANSIENT_PATTERNS = [
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'rate limit',
  'nonce too low',
  'replacement underpriced',
  '-32005',
  '-32009',
  'timeout',
  'socket hang up',
];

export function isTransientOperatorError(error: unknown): boolean {
  if (isDeterministicRevert(error)) return false;
  if (error instanceof Error) {
    const msg = error.message;
    return TRANSIENT_PATTERNS.some((p) => msg.includes(p));
  }
  return false;
}

// ── Retry schedule ──────────────────────────────────────────────────

export function buildOperatorRetrySchedule(
  maxRetries: number,
  baseDelayMs: number,
  maxDelayMs: number,
): Schedule.Schedule<unknown> {
  return Schedule.recurs(maxRetries).pipe(
    Schedule.addDelay((meta) =>
      Effect.succeed(
        Duration.millis(
          Math.min(baseDelayMs * 2 ** meta.attempt, maxDelayMs) * (0.5 + Math.random() * 0.5),
        ),
      ),
    ),
  );
}

// ── Gas clamp ──────────────────────────────────────────────────────

/**
 * Enforce the 20 gwei floor on maxPriorityFeePerGas and the 200 gwei cap
 * on maxFeePerGas, guaranteeing maxPriorityFeePerGas ≤ maxFeePerGas.
 *
 * On Ronin L2 the base fee is ~1 gwei so viem returns maxFee ≈ 2-3 gwei.
 * The floor then pushes priority to 20 gwei; without raising maxFee,
 * maxPriorityFeePerGas > maxFeePerGas and viem rejects the transaction.
 */
export function enforceOperatorGasCaps(params: GasParams): GasParams {
  const capped = enforceGasCaps(params);
  const priority =
    capped.maxPriorityFeePerGas < GAS_FLOOR_PRIORITY_FEE
      ? GAS_FLOOR_PRIORITY_FEE
      : capped.maxPriorityFeePerGas;

  // The floor can exceed the estimate: raise maxFee with it, never leave the pair inverted.
  // Safe against GAS_FEE_CAP because priority is already capped at MAX_PRIORITY_FEE_CAP (100 gwei).
  const maxFee = priority > capped.maxFeePerGas ? priority : capped.maxFeePerGas;

  return { maxPriorityFeePerGas: priority, maxFeePerGas: maxFee };
}

// ── Simulate pre-send ──────────────────────────────────────────────

/** Fallback selector for Error(string) reverts when the RPC omits data. */
export const FALLBACK_REVERT_DATA = '0x08c379a0' as `0x${string}`;

/**
 * Extract the revert data from a viem error chain.
 * viem wraps execution errors: ContractFunctionExecutionError → cause →
 * CallExecutionError/CallError → cause → the raw revert carrying `.data`.
 * Walks the cause chain (bounded) and falls back to the Error(string) selector.
 */
export function extractRevertData(err: unknown): `0x${string}` {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const candidate = current as { data?: unknown; revertData?: unknown };
    if (typeof candidate.data === 'string' && candidate.data.startsWith('0x')) {
      return candidate.data as `0x${string}`;
    }
    if (typeof candidate.revertData === 'string' && candidate.revertData.startsWith('0x')) {
      return candidate.revertData as `0x${string}`;
    }
    current = current.cause;
  }
  return FALLBACK_REVERT_DATA;
}

export function simulatePreSend<T>(
  simulateEffect: Effect.Effect<T, unknown>,
  sendEffect: (result: T) => Effect.Effect<`0x${string}`, unknown>,
  method: string,
  contractAddress: `0x${string}`,
): Effect.Effect<`0x${string}`, OperatorSimulationError | unknown> {
  return simulateEffect.pipe(
    Effect.catchCause((cause) => {
      const err = Cause.squash(cause);
      const msg = err instanceof Error ? err.message : String(err);
      const isRevert =
        msg.includes('execution reverted') ||
        msg.includes('call revert exception') ||
        (err instanceof Error && err.name === 'ContractFunctionExecutionError');
      if (isRevert) {
        return Effect.fail(
          new OperatorSimulationError({
            method,
            revertData: extractRevertData(err),
            contractAddress,
          }),
        );
      }
      return Effect.failCause(cause);
    }),
    Effect.flatMap((result) => sendEffect(result)),
  );
}

// ── Resilient transaction send ─────────────────────────────────────

export function sendOperatorTransaction(
  sendEffect: Effect.Effect<`0x${string}`, unknown>,
  method: string,
): Effect.Effect<
  `0x${string}`,
  OperatorTransientRpcError | OperatorDeterministicRevertError | OperatorTimeoutError | unknown
> {
  return sendEffect.pipe(
    Effect.tapError((err) =>
      effectLogError('operator:retry_attempt', { method, error: String(err) }),
    ),
    Effect.retry({
      while: (err: unknown) => isTransientOperatorError(err),
      schedule: buildOperatorRetrySchedule(
        DEFAULT_OPERATOR_RETRY_MAX,
        DEFAULT_OPERATOR_RETRY_BASE_MS,
        DEFAULT_OPERATOR_RETRY_MAX_MS,
      ),
    }),
    Effect.catchCause(
      (
        cause,
      ): Effect.Effect<
        `0x${string}`,
        OperatorTransientRpcError | OperatorDeterministicRevertError | OperatorTimeoutError
      > => {
        const err = Cause.squash(cause);
        if (isDeterministicRevert(err)) {
          const revertData = extractRevertData(err);
          return Effect.fail(new OperatorDeterministicRevertError({ method, revertData }));
        }
        if (Cause.isTimeoutError(err)) {
          return Effect.fail(
            new OperatorTimeoutError({
              method,
              timeoutMs: DEFAULT_OPERATOR_TIMEOUT_MS,
              attempts: DEFAULT_OPERATOR_RETRY_MAX,
            }),
          );
        }
        return Effect.fail(
          new OperatorTransientRpcError({
            method,
            cause: String(err),
            attempts: DEFAULT_OPERATOR_RETRY_MAX,
          }),
        );
      },
    ),
  );
}
