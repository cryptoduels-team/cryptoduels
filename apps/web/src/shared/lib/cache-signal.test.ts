import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCacheSignal = vi.fn(() => new AbortController().signal);
const mockCache = vi.fn(<T,>(fn: T) => fn) as <T>(fn: T) => T;

vi.mock('react', () => ({
  cache: mockCache,
  cacheSignal: mockCacheSignal,
}));

const { createCancellableCache } = await import('./cache-signal.js');

describe('createCancellableCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wraps fetcher with cache() for per-request deduplication', async () => {
    const fetcher = vi.fn().mockResolvedValue('result');
    const cached = createCancellableCache(fetcher);
    await cached('arg1');
    expect(mockCache).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('calls cacheSignal() inside the cached function', async () => {
    const fetcher = vi.fn().mockResolvedValue('result');
    const cached = createCancellableCache(fetcher);
    await cached('arg1');
    expect(mockCacheSignal).toHaveBeenCalledTimes(1);
  });

  it('passes AbortSignal as first argument to fetcher', async () => {
    const fetcher = vi.fn().mockResolvedValue('result');
    const cached = createCancellableCache(fetcher);
    await cached('arg1');
    expect(fetcher).toHaveBeenCalledWith(expect.any(AbortSignal), 'arg1');
  });

  it('passes all arguments to fetcher after the signal', async () => {
    const fetcher = vi.fn().mockResolvedValue('result');
    const cached = createCancellableCache(fetcher);
    await cached('arg1', 'arg2', 'arg3');
    expect(fetcher).toHaveBeenCalledWith(expect.any(AbortSignal), 'arg1', 'arg2', 'arg3');
  });

  it('returns the fetcher result', async () => {
    const fetcher = vi.fn().mockResolvedValue({ data: 'test' });
    const cached = createCancellableCache(fetcher);
    const result = await cached('arg1');
    expect(result).toEqual({ data: 'test' });
  });
});
