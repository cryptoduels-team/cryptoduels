/** get-query-client.ts — React `cache()`-wrapped server-side QueryClient
 *  factory. cache() dedupes within a single request; outside React's render
 *  cycle (incluido vitest), cache() acts as identity (single invocation per
 *  module load). Verificamos solo que devuelve un QueryClient con las opciones
 *  defaults compartidas. */

import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import getQueryClient from '@/lib/get-query-client';

describe('get-query-client — default export', () => {
  it('GQC.1 — returns a QueryClient instance', () => {
    const client = getQueryClient();
    expect(client).toBeInstanceOf(QueryClient);
  });

  it('GQC.2 — client inherits DEFAULT_QUERY_OPTIONS (staleTime 60s)', () => {
    const client = getQueryClient();
    const { queries } = client.getDefaultOptions();
    expect(queries?.staleTime).toBe(60_000);
    expect(queries?.gcTime).toBe(5 * 60_000);
    expect(queries?.retry).toBe(2);
    expect(queries?.refetchOnWindowFocus).toBe(false);
  });
});
