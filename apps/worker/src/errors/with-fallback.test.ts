import { describe, expect, it, vi } from 'vitest';
import { tryFirst, withFallback } from './with-fallback.js';

describe('withFallback', () => {
  it('returns primary result when primary succeeds', async () => {
    const primary = vi.fn(async () => 'primary-ok');
    const fallback = vi.fn(async () => 'fallback-ok');

    const result = await withFallback(primary, fallback);

    expect(result).toBe('primary-ok');
    expect(primary).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
  });

  it('returns fallback when primary throws', async () => {
    const primary = vi.fn(async () => {
      throw new Error('primary-fail');
    });
    const fallback = vi.fn(async () => 'fallback-ok');

    const result = await withFallback(primary, fallback);

    expect(result).toBe('fallback-ok');
    expect(primary).toHaveBeenCalledOnce();
    expect(fallback).toHaveBeenCalledOnce();
  });

  it('throws when both primary and fallback fail', async () => {
    const primary = vi.fn(async () => {
      throw new Error('primary-fail');
    });
    const fallback = vi.fn(async () => {
      throw new Error('fallback-fail');
    });

    await expect(withFallback(primary, fallback)).rejects.toThrow('fallback-fail');
  });

  it('suppresses error logging when logError=false', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const primary = vi.fn(async () => {
      throw new Error('fail');
    });
    const fallback = vi.fn(async () => 'ok');

    await withFallback(primary, fallback, false);

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('tryFirst', () => {
  it('returns first successful result', async () => {
    const fns = [
      async () => {
        throw new Error('fail');
      },
      async () => 'second-ok',
      async () => 'third-ok',
    ];

    const result = await tryFirst(...fns);
    expect(result).toBe('second-ok');
  });

  it('returns null when all fail', async () => {
    const fns = [
      async () => {
        throw new Error('a');
      },
      async () => {
        throw new Error('b');
      },
    ];

    const result = await tryFirst(...fns);
    expect(result).toBeNull();
  });

  it('returns first result when all succeed', async () => {
    const fns = [async () => 'first', async () => 'second'];

    const result = await tryFirst(...fns);
    expect(result).toBe('first');
  });

  it('returns null for empty array', async () => {
    const result = await tryFirst();
    expect(result).toBeNull();
  });
});
