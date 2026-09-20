import type { DefaultOptions } from '@tanstack/react-query';
import { QueryClient } from '@tanstack/react-query';

export const DEFAULT_QUERY_OPTIONS: DefaultOptions = {
  queries: {
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 2,
    refetchOnWindowFocus: false,
  },
};

export function makeQueryClient({
  defaultOptions,
}: {
  defaultOptions?: DefaultOptions;
} = {}): QueryClient {
  return new QueryClient({ defaultOptions: defaultOptions ?? DEFAULT_QUERY_OPTIONS });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') {
    // Server: always return a fresh client (never cache across requests)
    return makeQueryClient();
  }

  // Browser: reuse the singleton
  if (!browserQueryClient) {
    browserQueryClient = makeQueryClient();
  }
  return browserQueryClient;
}
