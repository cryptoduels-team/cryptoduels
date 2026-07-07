import {
  type QueryClient,
  dehydrate,
  type DehydrateOptions,
  type DehydratedState,
} from "@tanstack/react-query";

type PrefetchOptions = Parameters<QueryClient["prefetchQuery"]>[0];

export interface HydrationOptions extends DehydrateOptions {
  shouldDehydrateQuery?: (query: { queryKey: readonly unknown[] }) => boolean;
}

export async function createHydrationState(
  queryClient: QueryClient,
  options: readonly PrefetchOptions[],
  hydrationOptions?: HydrationOptions,
): Promise<DehydratedState> {
  await Promise.all(
    options.map((opt) =>
      queryClient.prefetchQuery(opt).catch(() => undefined),
    ),
  );
  return dehydrate(queryClient, hydrationOptions);
}

export async function createHydrationBoundary(
  queryClient: QueryClient,
  options: readonly PrefetchOptions[],
  hydrationOptions?: HydrationOptions,
): Promise<{ state: DehydratedState }> {
  const state = await createHydrationState(
    queryClient,
    options,
    hydrationOptions,
  );
  return { state };
}
