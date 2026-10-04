import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPrefetchQuery = vi.fn().mockReturnValue(new Promise(() => {}));
const mockDehydrate = vi.fn().mockReturnValue({
  queries: [{ queryKey: ['test'], state: { status: 'pending' } }],
});

vi.mock('@tanstack/react-query', () => ({
  dehydrate: mockDehydrate,
}));

const { createHydrationState } = await import('./prefetch-query.js');

function createMockQueryClient() {
  return {
    prefetchQuery: mockPrefetchQuery,
  } as unknown as Parameters<typeof createHydrationState>[0];
}

describe('createHydrationState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls prefetchQuery for each options entry', () => {
    const queryClient = createMockQueryClient();
    const options1 = { queryKey: ['duels', 'history', '0x1'], queryFn: () => Promise.resolve([]) };
    const options2 = {
      queryKey: ['wallet', 'balance', '0x1'],
      queryFn: () => Promise.resolve('0'),
    };

    createHydrationState(queryClient, [options1, options2]);

    expect(mockPrefetchQuery).toHaveBeenCalledTimes(2);
    expect(mockPrefetchQuery).toHaveBeenCalledWith(options1);
    expect(mockPrefetchQuery).toHaveBeenCalledWith(options2);
  });

  it('uses void (no await) for streaming prefetch', () => {
    const queryClient = createMockQueryClient();
    const options = { queryKey: ['test'], queryFn: () => Promise.resolve('data') };

    createHydrationState(queryClient, [options]);

    // prefetchQuery returns a Promise but we don't await it
    // The function should return synchronously
    expect(mockPrefetchQuery).toHaveBeenCalledTimes(1);
  });

  it('returns dehydrated state from queryClient', () => {
    const queryClient = createMockQueryClient();
    const expectedState = { queries: [{ queryKey: ['test'], state: { status: 'pending' } }] };

    const result = createHydrationState(queryClient, []);

    expect(mockDehydrate).toHaveBeenCalledWith(queryClient);
    expect(result).toEqual(expectedState);
  });

  it('handles empty options list gracefully', () => {
    const queryClient = createMockQueryClient();

    createHydrationState(queryClient, []);

    expect(mockPrefetchQuery).not.toHaveBeenCalled();
    expect(mockDehydrate).toHaveBeenCalledTimes(1);
  });
});
