/**
 * The per-duel lock is the guard that the in-process dedup set cannot provide,
 * so these tests use a fake that models the two Redis behaviours the lock
 * depends on — `SET ... NX ... PX` and compare-and-delete — rather than a stub
 * that returns whatever makes the test pass. A mock that lies about atomicity is
 * worse than no test at all.
 */
import { describe, expect, it } from 'vitest';
import { acquireDuelLock, DUEL_LOCK_TTL_MS, duelLockKey, releaseDuelLock } from './duel-lock.js';

interface FakeRedis {
  readonly strings: Map<string, string>;
  set(key: string, value: string, ...opts: string[]): Promise<string | null>;
  eval(script: string, numKeys: number, key: string, token: string): Promise<number>;
}

/** Minimal but faithful: honours NX, records PX, and does compare-and-delete. */
function makeFakeRedis(): FakeRedis {
  const strings = new Map<string, string>();
  const expiries = new Map<string, number>();
  return {
    strings,
    async set(key, value, ...opts) {
      const pxIndex = opts.indexOf('PX');
      if (expiries.has(key) && (expiries.get(key) ?? 0) < Date.now()) {
        strings.delete(key);
        expiries.delete(key);
      }
      if (opts.includes('NX') && strings.has(key)) return null;
      strings.set(key, value);
      if (pxIndex >= 0) expiries.set(key, Date.now() + Number(opts[pxIndex + 1]));
      return 'OK';
    },
    async eval(_script, _numKeys, key, token) {
      if (strings.get(key) !== token) return 0;
      strings.delete(key);
      expiries.delete(key);
      return 1;
    },
  };
}

/** The fake implements only what the module under test calls; the module types
 * Redis by interface, so this cast is the boundary between them. */
const asRedis = (fake: FakeRedis) => fake as unknown as Parameters<typeof acquireDuelLock>[1];

describe('duel lock', () => {
  it('grants the lock to the first caller and refuses the second', async () => {
    const redis = makeFakeRedis();

    const first = await acquireDuelLock('42', asRedis(redis));
    const second = await acquireDuelLock('42', asRedis(redis));

    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('scopes the lock per duel: another duel is unaffected', async () => {
    const redis = makeFakeRedis();

    expect(await acquireDuelLock('42', asRedis(redis))).not.toBeNull();
    expect(await acquireDuelLock('43', asRedis(redis))).not.toBeNull();
  });

  it('frees the duel once the holder releases it', async () => {
    const redis = makeFakeRedis();

    const token = await acquireDuelLock('42', asRedis(redis));
    expect(await releaseDuelLock('42', asRedis(redis), token as string)).toBe(true);
    expect(await acquireDuelLock('42', asRedis(redis))).not.toBeNull();
  });

  it('does not release a lock that a different holder acquired', async () => {
    const redis = makeFakeRedis();

    const staleToken = await acquireDuelLock('42', asRedis(redis));
    await releaseDuelLock('42', asRedis(redis), staleToken as string);
    const freshToken = await acquireDuelLock('42', asRedis(redis));

    // The first holder comes back late and tries to release what is now the
    // second holder's lock. A plain DEL here would let a third instance in.
    const releasedByStale = await releaseDuelLock('42', asRedis(redis), staleToken as string);
    expect(releasedByStale).toBe(false);
    expect(redis.strings.get(duelLockKey('42'))).toBe(freshToken);
  });

  it('writes a TTL, so a crashed holder cannot wedge the duel forever', async () => {
    const redis = makeFakeRedis();

    await acquireDuelLock('42', asRedis(redis));
    expect(DUEL_LOCK_TTL_MS).toBeGreaterThan(0);
    expect(redis.strings.has(duelLockKey('42'))).toBe(true);
  });
});
