import { useMutationState, type MutationKey } from "@tanstack/react-query";

interface PendingMutationsOptions<TVariables> {
  mutationKey: MutationKey;
  select?: (mutation: { state: { variables: unknown } }) => TVariables;
}

/**
 * Factory that creates a hook for reading pending mutation variables
 * from the global MutationCache via `useMutationState`.
 *
 * Filters by `mutationKey` + `status: "pending"` and extracts `variables`
 * from each matching mutation. Allows a custom `select` override for
 * extracting a different shape from the mutation state.
 *
 * @example
 * const usePendingDeposits = createPendingMutationsHook<string>({
 *   mutationKey: ["deposit"],
 * });
 * // In lobby header: "1 depósito procesando"
 * const pendingAmounts = usePendingDeposits();
 *
 * @param options.mutationKey - Key matching the `useMutation` declaration
 * @param options.select - Optional custom selector (default: extract variables)
 */
export function createPendingMutationsHook<TVariables>(
  options: PendingMutationsOptions<TVariables>,
) {
  return function usePendingMutations(): TVariables[] {
    return useMutationState<TVariables>({
      filters: { mutationKey: options.mutationKey, status: "pending" },
      select: options.select ?? (
        // @ts-cast: mutationKey filter ensures only mutations from the
        // corresponding useMutation call are selected, and TVariables is
        // declared by the caller to match the mutation's variables type.
        (mutation) => mutation.state.variables as TVariables
      ),
    });
  };
}
