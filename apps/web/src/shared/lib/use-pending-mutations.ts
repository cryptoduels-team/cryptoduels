import { useMutationState } from '@tanstack/react-query';

interface PendingMutationsConfig {
  mutationKey: readonly unknown[];
  select?: (mutation: unknown) => unknown;
}

export function usePendingMutations(config: PendingMutationsConfig): number {
  const mutations = useMutationState({
    filters: { mutationKey: config.mutationKey, status: 'pending' },
    select: config.select,
  });
  return mutations.length;
}

export type { PendingMutationsConfig };
