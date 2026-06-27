import { describe, it, expect, beforeEach } from 'vitest';
import Redis from 'ioredis-mock';
import { FencingToken } from './fencing-token.js';

describe('FencingToken', () => {
  let redis: InstanceType<typeof Redis>;
  let fencing: FencingToken;

  beforeEach(async () => {
    redis = new Redis();
    await redis.flushall();
    fencing = new FencingToken(redis);
  });

  it('returns monotonically increasing tokens', async () => {
    const t1 = await fencing.next('player:0xabc');
    const t2 = await fencing.next('player:0xabc');
    const t3 = await fencing.next('player:0xabc');

    expect(t1).toBe(1n);
    expect(t2).toBe(2n);
    expect(t3).toBe(3n);
  });

  it('uses correct Redis key format', async () => {
    const token = await fencing.next('player:0xabc');

    const stored = await redis.get('fence:player:0xabc');
    expect(stored).toBe('1');
    expect(token).toBe(1n);
  });

  it('tracks different resources independently', async () => {
    const t1 = await fencing.next('player:0xaaa');
    const t2 = await fencing.next('player:0xbbb');

    expect(t1).toBe(1n);
    expect(t2).toBe(1n);
  });
});
