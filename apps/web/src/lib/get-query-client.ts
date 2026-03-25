import { QueryClient } from '@tanstack/react-query';
import { cache } from 'react';
import { DEFAULT_QUERY_OPTIONS } from '@/lib/query-client';

// React cache ensures one QueryClient per request in Server Components.
// Browser path falls back to the singleton in query-client.ts via QueryProvider.
const getQueryClient = cache(() => new QueryClient({ defaultOptions: DEFAULT_QUERY_OPTIONS }));

export default getQueryClient;
