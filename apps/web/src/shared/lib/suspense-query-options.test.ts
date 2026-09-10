import { queryOptions } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { staleTimes } from './query-options.js';
import { createSuspenseQueryOptions } from './suspense-query-options.js';

describe('createSuspenseQueryOptions', () => {
  const mockQueryFn = vi.fn().mockResolvedValue({ id: 'duel-1', status: 'active' });

  it('returns valid queryOptions with correct queryKey', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['duels', 'detail', 'duel-1'],
      queryFn: mockQueryFn,
      domain: 'inDuel',
    });
    expect(opts.queryKey).toEqual(['duels', 'detail', 'duel-1']);
  });

  it('includes staleTime from domain config', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['duels', 'detail', 'duel-1'],
      queryFn: mockQueryFn,
      domain: 'inDuel',
    });
    expect(opts.staleTime).toBe(staleTimes.inDuel);
  });

  it('does not include enabled field (incompatible with useSuspenseQuery)', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['duels', 'detail', 'duel-1'],
      queryFn: mockQueryFn,
      domain: 'inDuel',
    });
    expect(opts).not.toHaveProperty('enabled');
  });

  it('allows custom staleTime override', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['wallet', 'balance', '0xabc'],
      queryFn: mockQueryFn,
      domain: 'balance',
      staleTime: 10_000,
    });
    expect(opts.staleTime).toBe(10_000);
  });

  it('includes queryFn', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['config', 'tiers'],
      queryFn: mockQueryFn,
      domain: 'config',
    });
    expect(opts.queryFn).toBe(mockQueryFn);
  });

  it('produces options compatible with queryOptions() shape', () => {
    const opts = createSuspenseQueryOptions({
      queryKey: ['duels', 'history', '0xabc'],
      queryFn: mockQueryFn,
      domain: 'history',
    });
    // Should be assignable to queryOptions() output type
    const validated = queryOptions(opts);
    expect(validated.queryKey).toEqual(['duels', 'history', '0xabc']);
    expect(validated.queryFn).toBe(mockQueryFn);
  });
});
