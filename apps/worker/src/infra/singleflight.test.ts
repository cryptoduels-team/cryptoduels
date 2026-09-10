import { describe, expect, it, vi } from 'vitest';
import { Singleflight } from './singleflight.js';

describe('Singleflight', () => {
  it('executes function and returns result', async () => {
    const sf = new Singleflight();
    const fn = vi.fn().mockResolvedValue(42);

    const result = await sf.exec('key1', fn);

    expect(result).toBe(42);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('deduplicates concurrent calls with same key', async () => {
    const sf = new Singleflight();
    let callCount = 0;
    const fn = vi.fn().mockImplementation(async () => {
      callCount++;
      return `result-${callCount}`;
    });

    const [r1, r2, r3] = await Promise.all([
      sf.exec('key1', fn),
      sf.exec('key1', fn),
      sf.exec('key1', fn),
    ]);

    expect(fn).toHaveBeenCalledOnce();
    expect(r1).toBe('result-1');
    expect(r2).toBe('result-1');
    expect(r3).toBe('result-1');
  });

  it('different keys execute independently', async () => {
    const sf = new Singleflight();
    const fn = vi.fn().mockImplementation(async (key: string) => `done-${key}`);

    const [r1, r2] = await Promise.all([sf.exec('a', () => fn('a')), sf.exec('b', () => fn('b'))]);

    expect(fn).toHaveBeenCalledTimes(2);
    expect(r1).toBe('done-a');
    expect(r2).toBe('done-b');
  });

  it('propagates errors to all waiters', async () => {
    const sf = new Singleflight();
    const error = new Error('RPC failed');
    const fn = vi.fn().mockRejectedValue(error);

    const [err1, err2] = await Promise.allSettled([sf.exec('key1', fn), sf.exec('key1', fn)]);

    expect(err1.status).toBe('rejected');
    expect(err1).toMatchObject({ reason: error });
    expect(err2.status).toBe('rejected');
    expect(err2).toMatchObject({ reason: error });
  });

  it('new call after resolve executes again', async () => {
    const sf = new Singleflight();
    let count = 0;
    const fn = vi.fn().mockImplementation(async () => ++count);

    const r1 = await sf.exec('key1', fn);
    const r2 = await sf.exec('key1', fn);

    expect(r1).toBe(1);
    expect(r2).toBe(2);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('handles 100 concurrent calls with 3 unique keys', async () => {
    const sf = new Singleflight();
    let callCount = 0;
    const fn = vi.fn().mockImplementation(async () => {
      callCount++;
      return callCount;
    });

    const results = await Promise.all(
      Array.from({ length: 99 }, (_, i) => sf.exec(`key-${i % 3}`, fn)),
    );

    // 3 unique keys → 3 executions total
    expect(fn).toHaveBeenCalledTimes(3);
    // All calls with key-0 return the same value (indices 0, 3, 6, ...)
    expect(results[0]).toBe(results[3]);
    expect(results[0]).toBe(results[6]);
    // key-1 calls (indices 1, 4, 7, ...) all return same value
    expect(results[1]).toBe(results[4]);
    // key-2 calls (indices 2, 5, 8, ...) all return same value
    expect(results[2]).toBe(results[5]);
  });

  it('different string keys do not collide', async () => {
    const sf = new Singleflight();
    const fn = vi.fn().mockResolvedValue('ok');

    await sf.exec('player:0xabc', fn);
    await sf.exec('player:0xdef', fn);

    expect(fn).toHaveBeenCalledTimes(2);
  });
});
