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
 */
export function extractContractRevert(error: unknown): ContractRevertInfo | null {
  if (!(error instanceof BaseError)) return null;

  // Walk the cause chain looking for ContractFunctionRevertedError
  const reverted = error.walk(
    (e) => e instanceof ContractFunctionRevertedError,
  );

  if (reverted instanceof ContractFunctionRevertedError) {
    return {
      revertName: reverted.errorName ?? null,
      revertArgs: reverted.args ?? null,
      message: reverted.message,
    };
  }

  // Fallback: check for ContractFunctionExecutionError (simulation failures)
  const execution = error.walk(
    (e) => e instanceof ContractFunctionExecutionError,
  );

  if (execution instanceof ContractFunctionExecutionError) {
    return {
      revertName: execution.errorName ?? null,
      revertArgs: null,
      message: execution.message,
    };
  }

  return null;
}
