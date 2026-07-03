import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next/navigation', () => ({
  unstable_rethrow: vi.fn((error: unknown) => {
    // Simulate Next.js behavior: rethrow framework errors (notFound, redirect)
    if (error instanceof Error && error.message.startsWith('NEXT_')) {
      throw error;
    }
    // Don't rethrow regular errors
  }),
}));

const { unstable_rethrow } = await import('next/navigation');
const { withServerRethrow } = await import('./server-rethrow.js');

describe('withServerRethrow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the result on success', async () => {
    const fn = vi.fn().mockResolvedValue('success');
    const result = await withServerRethrow(fn);
    expect(result).toBe('success');
  });

  it('calls unstable_rethrow in catch block', async () => {
    const error = new Error('Something went wrong');
    const fn = vi.fn().mockRejectedValue(error);
    await expect(withServerRethrow(fn)).rejects.toThrow('Something went wrong');
    expect(unstable_rethrow).toHaveBeenCalledWith(error);
  });

  it('rethrows framework errors (notFound, redirect) without catching them', async () => {
    const frameworkError = new Error('NEXT_NOT_FOUND');
    const fn = vi.fn().mockRejectedValue(frameworkError);
    await expect(withServerRethrow(fn)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(unstable_rethrow).toHaveBeenCalledWith(frameworkError);
  });

  it('passes arguments to the wrapped function', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    await withServerRethrow(fn, 'arg1', 'arg2');
    expect(fn).toHaveBeenCalledWith('arg1', 'arg2');
  });
});
