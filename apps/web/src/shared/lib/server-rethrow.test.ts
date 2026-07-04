import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('next/navigation', () => ({
  unstable_rethrow: vi.fn(),
}));

import { unstable_rethrow } from 'next/navigation';
import { withServerRethrow } from './server-rethrow';

const mockUnstableRethrow = vi.mocked(unstable_rethrow);

describe('withServerRethrow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the result when fn succeeds', async () => {
    const fn = vi.fn().mockResolvedValue('success');

    const result = await withServerRethrow(fn);

    expect(result).toBe('success');
    expect(mockUnstableRethrow).not.toHaveBeenCalled();
  });

  it('calls unstable_rethrow when fn throws', async () => {
    const error = new Error('fetch failed');
    const fn = vi.fn().mockRejectedValue(error);

    await expect(withServerRethrow(fn)).rejects.toThrow('fetch failed');

    expect(mockUnstableRethrow).toHaveBeenCalledWith(error);
  });

  it('re-throws Next.js internals (notFound, redirect) via unstable_rethrow', async () => {
    const redirectError = new Error('NEXT_REDIRECT');
    mockUnstableRethrow.mockImplementationOnce((err: unknown) => {
      throw err;
    });
    const fn = vi.fn().mockRejectedValue(redirectError);

    await expect(withServerRethrow(fn)).rejects.toThrow('NEXT_REDIRECT');

    expect(mockUnstableRethrow).toHaveBeenCalledWith(redirectError);
  });

  it('lets non-Next.js errors pass through after unstable_rethrow check', async () => {
    const dbError = new Error('Database connection failed');
    mockUnstableRethrow.mockImplementationOnce(() => {
      // unstable_rethrow does nothing for non-Next.js errors
    });
    const fn = vi.fn().mockRejectedValue(dbError);

    await expect(withServerRethrow(fn)).rejects.toThrow('Database connection failed');

    expect(mockUnstableRethrow).toHaveBeenCalledWith(dbError);
  });

  it('works with synchronous-looking async (await inside)', async () => {
    const fn = vi.fn().mockImplementation(async () => {
      await Promise.resolve();
      return 42;
    });

    const result = await withServerRethrow(fn);

    expect(result).toBe(42);
  });
});
