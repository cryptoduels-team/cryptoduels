'use client';

import { useMutationState } from '@tanstack/react-query';

/**
 * Tracks pending mutations by key across components without props or global state.
 *
 * Uses TanStack Query's `useMutationState` to read from the global MutationCache.
 * For the hook to work, the corresponding `useMutation` must declare a matching
 * `mutationKey`.
 *
 * @example
 * // In useDeposit hook:
 * useMutation({ mutationKey: ['deposit', address], mutationFn: ... })
 *
 * // In lobby header (separate component):
 * const pending = usePendingMutations(['deposit', address]);
 * if (pending.length > 0) showBadge(`${pending.length} depósito(s) en proceso`);
 *
 * @param mutationKey - The mutation key to filter by (must match useMutation's mutationKey)
 * @returns Array of pending mutation variables
 */
export function usePendingMutations<TVariables = unknown>(
  mutationKey: readonly unknown[],
): TVariables[] {
  return useMutationState<TVariables>({
    filters: { mutationKey: [...mutationKey], status: 'pending' },
    select: (mutation) => mutation.state.variables as TVariables,
  });
}
