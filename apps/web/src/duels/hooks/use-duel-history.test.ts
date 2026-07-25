import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: vi.fn((_config: unknown) => ({
    data: { pages: [] },
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  })),
}));

const { useInfiniteQuery } = await import('@tanstack/react-query');
const { createDuelHistoryConfig, useDuelHistory } = await import('./use-duel-history.js');

describe('createDuelHistoryConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets enabled to false when address is empty', () => {
    const config = createDuelHistoryConfig('');
    expect(config.enabled).toBe(false);
  });

  it('sets enabled to true when address is provided', () => {
    const config = createDuelHistoryConfig('0xabc123');
    expect(config.enabled).toBe(true);
  });

  it('uses cursor-based pagination with undefined initialPageParam', () => {
    const config = createDuelHistoryConfig('0xabc123');
    expect(config.initialPageParam).toBeUndefined();
  });

  it('sets staleTime to 60 seconds for historical data', () => {
    const config = createDuelHistoryConfig('0xabc123');
    expect(config.staleTime).toBe(60_000);
  });

  it('getNextPageParam returns nextCursor when available', () => {
    const config = createDuelHistoryConfig('0xabc123');
    const result = config.getNextPageParam({ duels: [], nextCursor: 'cursor-abc' });
    expect(result).toBe('cursor-abc');
  });

  it('getNextPageParam returns undefined when nextCursor is null', () => {
    const config = createDuelHistoryConfig('0xabc123');
    const result = config.getNextPageParam({ duels: [], nextCursor: null });
    expect(result).toBeUndefined();
  });
});

describe('useDuelHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls useInfiniteQuery with the config', () => {
    useDuelHistory('0xabc123');
    expect(useInfiniteQuery).toHaveBeenCalledTimes(1);
    const passedConfig = vi.mocked(useInfiniteQuery).mock.calls[0][0] as {
      enabled: boolean;
      initialPageParam: unknown;
      staleTime: number;
    };
    expect(passedConfig.enabled).toBe(true);
    expect(passedConfig.initialPageParam).toBeUndefined();
    expect(passedConfig.staleTime).toBe(60_000);
  });

  it('passes enabled=false when address is empty', () => {
    useDuelHistory('');
    const passedConfig = vi.mocked(useInfiniteQuery).mock.calls[0][0] as {
      enabled: boolean;
    };
    expect(passedConfig.enabled).toBe(false);
  });
});
