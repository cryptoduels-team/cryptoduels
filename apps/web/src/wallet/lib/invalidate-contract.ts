'use client';

import type { QueryClient } from '@tanstack/react-query';
import { readContractQueryKey } from 'wagmi/query';

type ReadContractQueryKeyParams = Parameters<typeof readContractQueryKey>[0];

/**
 * Invalidates a specific Wagmi contract read query with precise cache scoping.
 *
 * Uses `readContractQueryKey` from `wagmi/query` to construct the exact queryKey
 * that Wagmi uses internally for `useReadContract`. This avoids invalidating ALL
 * contract reads when only one needs refreshing.
 *
 * @example
 * // After a deposit, invalidate only the escrow balance query:
 * invalidateContractRead(queryClient, {
 *   address: VAULT_ADDRESS,
 *   abi: vaultAbi,
 *   functionName: 'escrowBalance',
 *   args: [playerAddress],
 * });
 *
 * @param queryClient - The TanStack Query client
 * @param params - Contract read parameters (same as useReadContract)
 * @param options - Optional invalidate options (refetchType, etc.)
 */
export function invalidateContractRead(
  queryClient: QueryClient,
  params: ReadContractQueryKeyParams,
  options?: { refetchType?: 'active' | 'inactive' | 'all' },
): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: readContractQueryKey(params),
    ...options,
  });
}
