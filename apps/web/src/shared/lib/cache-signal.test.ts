import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('react', () => ({
  cache: vi.fn(),
  cacheSignal: vi.fn(),
}));

import { cache, cacheSignal } from 'react';
import { createCancellableCache } from './cache-signal';

const mockCache = vi.mocked(cache);
const mockCacheSignal = vi.mocked(cacheSignal);

describe('createCancellableCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('wraps the function with React cache()', () => {
    const fn = vi.fn().mockResolvedValue('result');

    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => impl as never);

    const cached = createCancellableCache(fn);

    expect(mockCache).toHaveBeenCalledTimes(1);
    expect(typeof cached).toBe('function');
  });

  it('passes cacheSignal() AbortSignal to the wrapped function', async () => {
    const abortSignal = new AbortController().signal;
    mockCacheSignal.mockReturnValue(abortSignal);
    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => impl as never);

    const fn = vi.fn().mockResolvedValue('data');
    const cached = createCancellableCache(fn);

    await cached('arg1');

    expect(fn).toHaveBeenCalledWith('arg1', abortSignal);
  });

  it('returns the result of the wrapped function', async () => {
    const abortSignal = new AbortController().signal;
    mockCacheSignal.mockReturnValue(abortSignal);
    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => impl as never);

    const fn = vi.fn().mockResolvedValue(42);
    const cached = createCancellableCache(fn);

    const result = await cached('input');

    expect(result).toBe(42);
  });

  it('deduplicates calls with same arguments (React.cache behavior)', async () => {
    const abortSignal = new AbortController().signal;
    mockCacheSignal.mockReturnValue(abortSignal);

    let callCount = 0;
    const fn = vi.fn().mockImplementation(async () => ++callCount);

    // Simulate React.cache deduplication: same args = same result
    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => {
      const cacheMap = new Map<string, unknown>();
      return ((...args: unknown[]) => {
        const key = JSON.stringify(args);
        if (cacheMap.has(key)) return cacheMap.get(key);
        const result = impl(...args);
        cacheMap.set(key, result);
        return result;
      }) as never;
    });

    const cached = createCancellableCache(fn);

    const result1 = await cached('same-arg');
    const result2 = await cached('same-arg');

    expect(result1).toBe(1);
    expect(result2).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('handles multiple different arguments independently', async () => {
    const abortSignal = new AbortController().signal;
    mockCacheSignal.mockReturnValue(abortSignal);
    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => impl as never);

    const fn = vi.fn().mockImplementation(async (arg: string) => `result-${arg}`);
    const cached = createCancellableCache(fn);

    const r1 = await cached('a');
    const r2 = await cached('b');

    expect(r1).toBe('result-a');
    expect(r2).toBe('result-b');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('propagates errors from the wrapped function', async () => {
    const abortSignal = new AbortController().signal;
    mockCacheSignal.mockReturnValue(abortSignal);
    mockCache.mockImplementation((impl: (...args: unknown[]) => unknown) => impl as never);

    const fn = vi.fn().mockRejectedValue(new Error('fetch failed'));
    const cached = createCancellableCache(fn);

    await expect(cached('arg')).rejects.toThrow('fetch failed');
  });
});
