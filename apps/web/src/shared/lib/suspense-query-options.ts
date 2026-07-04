interface SuspenseQueryConfig<TData> {
  queryKey: readonly unknown[];
  queryFn: (context: unknown) => Promise<TData>;
  staleTime?: number;
  gcTime?: number;
}

export function createSuspenseQueryOptions<TData>(
  config: SuspenseQueryConfig<TData>,
): {
  queryKey: readonly unknown[];
  queryFn: (context: unknown) => Promise<TData>;
  staleTime: number;
  gcTime?: number;
} {
  return {
    queryKey: config.queryKey,
    queryFn: config.queryFn,
    staleTime: config.staleTime ?? 0,
    ...(config.gcTime !== undefined && { gcTime: config.gcTime }),
  };
}

export type { SuspenseQueryConfig };
