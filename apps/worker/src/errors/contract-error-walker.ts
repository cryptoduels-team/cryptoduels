/**
 * Contract error walking — extract revert reason from viem BaseError chain.
 *
 * viem 2.x wraps contract errors in a chain: TransportRequestError →
 * ContractFunctionRevertedError. This helper walks the chain to extract
 * the revert name and args, which we log and map to domain errors.
 *
 * @see error-handling-patterns SKILL.md §Contract Interactions
 */

import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionExecutionError,
} from 'viem';

export interface ContractRevertInfo {
  /** Revert name from the custom error (e.g. 'InsufficientBalance') */
  revertName: string | null;
  /** Decoded args if the error ABI was available */
  revertArgs: unknown;
  /** Original error message */
  message: string;
}

/**
 * Walk a viem error chain to extract contract revert details.
 * Returns null if the error is not a contract revert.
 *
 * Note: BaseError.walk() accepts (err: unknown) => boolean, not a type guard.
 * We walk once to a BaseError, then instanceof-check for the specific subclass.
 */
export function extractContractRevert(error: unknown): ContractRevertInfo | null {
  if (!(error instanceof BaseError)) return null;

  // Walk the cause chain looking for ContractFunctionRevertedError
  const base = error.walk(
    (e): e is BaseError => e instanceof BaseError,
  );
  if (!base) return null;

  if (base instanceof ContractFunctionRevertedError) {
    return {
      revertName: base.data?.errorName ?? null,
      revertArgs: base.data?.args ?? null,
      message: base.message,
    };
  }

  // Fallback: check for ContractFunctionExecutionError (simulation failures)
  const execution = error.walk(
    (e): e is BaseError => e instanceof BaseError,
  );
  if (!execution) return null;

  if (execution instanceof ContractFunctionExecutionError) {
    return {
      revertName: null,
      revertArgs: null,
      message: execution.message,
    };
  }

  return null;
}
