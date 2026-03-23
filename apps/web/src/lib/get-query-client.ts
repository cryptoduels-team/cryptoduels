import { QueryClient } from '@tanstack/react-query';
import { cache } from 'react';

// React cache ensures one QueryClient per request in Server Components.
// Browser path falls back to the singleton in query-client.ts via QueryProvider.
const getQueryClient = cache(
  () =>
    new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 60 * 1000,
          gcTime: 5 * 60_000,
          retry: 2,
          refetchOnWindowFocus: false,
        },
      },
    }),
);

export default getQueryClient;
