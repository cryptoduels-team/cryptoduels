import { describe, expect, it } from 'vitest';
import { createSuspenseQueryOptions, type SuspenseQueryConfig } from './suspense-query-options';

describe('createSuspenseQueryOptions', () => {
  it('creates options with queryKey and queryFn', () => {
    const queryFn = vi.fn();
    const config: SuspenseQueryConfig<string> = {
      queryKey: ['duels', 'detail', '123'],
      queryFn,
    };

    const options = createSuspenseQueryOptions(config);

    expect(options.queryKey).toEqual(['duels', 'detail', '123']);
    expect(options.queryFn).toBe(queryFn);
  });

  it('includes staleTime when provided', () => {
    const config: SuspenseQueryConfig<string> = {
      queryKey: ['duels', 'list'],
      queryFn: vi.fn(),
      staleTime: 5_000,
    };

    const options = createSuspenseQueryOptions(config);

    expect(options.staleTime).toBe(5_000);
  });

  it('includes gcTime when provided', () => {
    const config: SuspenseQueryConfig<string> = {
      queryKey: ['leaderboard'],
      queryFn: vi.fn(),
      gcTime: 10 * 60 * 1000,
    };

    const options = createSuspenseQueryOptions(config);

    expect(options.gcTime).toBe(600_000);
  });

  it('defaults staleTime to 0 when not provided', () => {
    const config: SuspenseQueryConfig<string> = {
      queryKey: ['duels'],
      queryFn: vi.fn(),
    };

    const options = createSuspenseQueryOptions(config);

    expect(options.staleTime).toBe(0);
  });

  it('does NOT include enabled property (useSuspenseQuery does not support it)', () => {
    const config: SuspenseQueryConfig<string> = {
      queryKey: ['duels'],
      queryFn: vi.fn(),
    };

    const options = createSuspenseQueryOptions(config);

    expect(options).not.toHaveProperty('enabled');
  });

  it('preserves queryKey as readonly tuple', () => {
    const key = ['duels', 'detail', 'abc'] as const;
    const config: SuspenseQueryConfig<string> = {
      queryKey: key,
      queryFn: vi.fn(),
    };

    const options = createSuspenseQueryOptions(config);

    expect(options.queryKey).toBe(key);
  });
});
