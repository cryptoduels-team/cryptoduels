'use client';

import { useSimulateContract, useWriteContract } from 'wagmi';
import type { Abi, Address } from 'viem';

/**
 * Combined simulate + write hook for ERC-20 contract interactions.
 *
 * Wraps Wagmi v2's `useSimulateContract` (pre-validates the tx will succeed
 * before the wallet popup) and `useWriteContract` (sends the tx). The
 * simulate request is passed directly to `writeContract` to avoid
 * re-specifying args.
 *
 * @security `useSimulateContract` catches reverts BEFORE the wallet prompt,
 *   preventing wasted gas on doomed transactions.
 *
 * @returns Combined state:
 *   - `simulateRequest` — the prepared tx request (undefined if sim failed/disabled)
 *   - `simulateError` — simulation error (revert reason, etc.)
 *   - `isSimulating` — true while simulation is in flight
 *   - `writeContract` — sends the tx using the simulated request
 *   - `isPending` — true while the tx is being sent
 *   - `writeError` — error from the write step
 */
export interface UseSimulateWriteArgs {
  address: Address;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
  account: `0x${string}` | undefined;
  enabled?: boolean;
}

export function useSimulateWrite({
  address,
  abi,
  functionName,
  args,
  account,
  enabled = true,
}: UseSimulateWriteArgs) {
  const {
    data: simulateData,
    error: simulateError,
    isLoading: isSimulating,
  } = useSimulateContract({
    address,
    abi,
    functionName,
    args,
    account,
    query: { enabled: enabled && !!account },
  });

  const {
    writeContract,
    isPending,
    error: writeError,
  } = useWriteContract();

  return {
    simulateRequest: simulateData?.request,
    simulateError,
    isSimulating,
    writeContract,
    isPending,
    writeError,
  };
}
