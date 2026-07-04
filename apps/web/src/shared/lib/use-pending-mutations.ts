import { useMutationState, type MutationKey } from "@tanstack/react-query";

interface PendingMutationsOptions {
  mutationKey: MutationKey;
}

export function createPendingMutationsHook<TVariables>(
  options: PendingMutationsOptions,
) {
  return function usePendingMutations(): TVariables[] {
    return useMutationState<TVariables[]>({
      filters: { mutationKey: options.mutationKey, status: "pending" },
      // Cast is safe: mutationKey filter ensures only mutations from the
      // corresponding useMutation call are selected, and TVariables is
      // declared by the caller to match the mutation's variables type.
      select: (mutation) => mutation.state.variables as TVariables,
    });
  };
}
