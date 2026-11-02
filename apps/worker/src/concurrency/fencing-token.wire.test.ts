/**
 * FencingToken — monotonic token per resource, on a real Redis.
 *
 * A fencing token is what makes a stale lock holder harmless: the storage that
 * accepts writes compares token numbers and rejects anything below the highest
 * it has seen. The counter must therefore be strictly monotonic (INCR), and it
 * must live in Redis so every worker instance shares one sequence.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { FencingToken } from './fencing-token.js';

const available = await probeWireRedis();

describe.skipIf(!available)('FencingToken (wire)', () => {
  const redis = useWireRedis();

  it('returns monotonically increasing tokens', async () => {
    const fencing = new FencingToken(redis());

    expect(await fencing.next('player:0xabc')).toBe(1n);
    expect(await fencing.next('player:0xabc')).toBe(2n);
    expect(await fencing.next('player:0xabc')).toBe(3n);
  });

  it('stores the token under the documented key', async () => {
    const fencing = new FencingToken(redis());

    const token = await fencing.next('player:0xabc');

    expect(token).toBe(1n);
    expect(await redis().get('fence:player:0xabc')).toBe('1');
  });

  it('tracks different resources independently', async () => {
    const fencing = new FencingToken(redis());

    expect(await fencing.next('player:0xaaa')).toBe(1n);
    expect(await fencing.next('player:0xbbb')).toBe(1n);
  });

  it('never repeats a token under concurrency: 20 parallel calls yield 1..20', async () => {
    const fencing = new FencingToken(redis());

    const tokens = await Promise.all(
      Array.from({ length: 20 }, () => fencing.next('duel:concurrent')),
    );

    const values = tokens.map((t) => Number(t)).sort((a, b) => a - b);
    expect(values).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});
