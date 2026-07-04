import { type QueryClient, dehydrate } from "@tanstack/react-query";

type PrefetchOptions = Parameters<QueryClient["prefetchQuery"]>[0];

export function createHydrationState(
  queryClient: QueryClient,
  options: PrefetchOptions[],
): ReturnType<typeof dehydrate> {
  for (const opt of options) {
    void queryClient.prefetchQuery(opt);
  }
  return dehydrate(queryClient);
}
