import type { QueryClient } from '@tanstack/react-query'
import { readContractQueryKey } from 'wagmi/query'

type ReadContractParams = Parameters<typeof readContractQueryKey>[0]

/**
 * Invalidates a Wagmi `useReadContract` query by its exact query key.
 *
 * Uses `readContractQueryKey` from `wagmi/query` to compute the same key
 * that Wagmi generates internally, then calls `invalidateQueries` on the
 * provided QueryClient. This forces a re-fetch on the next render.
 *
 * @example
 * // After a successful deposit, invalidate the escrow balance:
 * const queryClient = useQueryClient()
 * invalidateContractRead(queryClient, {
 *   address: VAULT_ADDRESS,
 *   functionName: 'escrowBalance',
 *   args: [playerAddress],
 * })
 *
 * @param queryClient - The TanStack Query client (from `useQueryClient()`)
 * @param params - Same shape as `useReadContract({ address, abi, functionName, args })`
 */
export function invalidateContractRead(
  queryClient: QueryClient,
  params: ReadContractParams,
): void {
  queryClient.invalidateQueries({
    queryKey: readContractQueryKey(params),
  })
}
