import { type QueryFunction, type QueryKey } from "@tanstack/react-query";

interface SuspenseQueryOptions<TData> {
  staleTime?: number;
  gcTime?: number;
}

export function createSuspenseQueryOptions<TData>(
  queryKey: QueryKey,
  queryFn: QueryFunction<TData, QueryKey>,
  options?: SuspenseQueryOptions<TData>,
) {
  return {
    queryKey,
    queryFn,
    staleTime: options?.staleTime ?? 5_000,
    ...(options?.gcTime !== undefined ? { gcTime: options.gcTime } : {}),
  };
}
