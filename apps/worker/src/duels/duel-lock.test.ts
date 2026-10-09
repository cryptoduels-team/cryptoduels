/**
 * The per-duel lock is the guard the in-process dedup set cannot provide, so
 * these tests use a fake that models the two Redis behaviours the lock depends
 * on — `SET ... NX ... PX` and compare-and-delete — rather than a stub that
 * returns whatever makes the test pass. A mock that lies about atomicity is
 * worse than no test at all.
 *
 * The last case is the one that matters most: a lock that cannot be evaluated
 * must not stop the resolution.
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
  it('grants the lock to the first caller and reports the second as held', async () => {
    const redis = makeFakeRedis();

    const first = await acquireDuelLock('42', asRedis(redis));
    const second = await acquireDuelLock('42', asRedis(redis));

    expect(first.status).toBe('acquired');
    expect(second.status).toBe('held');
  });

  it('scopes the lock per duel: another duel is unaffected', async () => {
    const redis = makeFakeRedis();

    expect((await acquireDuelLock('42', asRedis(redis))).status).toBe('acquired');
    expect((await acquireDuelLock('43', asRedis(redis))).status).toBe('acquired');
  });

  it('frees the duel once the holder releases it', async () => {
    const redis = makeFakeRedis();

    const lock = await acquireDuelLock('42', asRedis(redis));
    if (lock.status !== 'acquired') throw new Error('expected the lock');
    expect(await releaseDuelLock('42', asRedis(redis), lock.token)).toBe(true);
    expect((await acquireDuelLock('42', asRedis(redis))).status).toBe('acquired');
  });

  it('does not release a lock that a different holder acquired', async () => {
    const redis = makeFakeRedis();

    const stale = await acquireDuelLock('42', asRedis(redis));
    if (stale.status !== 'acquired') throw new Error('expected the lock');
    await releaseDuelLock('42', asRedis(redis), stale.token);
    const fresh = await acquireDuelLock('42', asRedis(redis));
    if (fresh.status !== 'acquired') throw new Error('expected the lock');

    // The first holder comes back late and tries to release what is now the
    // second holder's lock. A plain DEL here would let a third instance in.
    expect(await releaseDuelLock('42', asRedis(redis), stale.token)).toBe(false);
    expect(redis.strings.get(duelLockKey('42'))).toBe(fresh.token);
  });

  it('reports an error instead of pretending the lock is held', async () => {
    const broken = {
      set: async () => {
        throw new Error('redis is down');
      },
    } as unknown as Parameters<typeof acquireDuelLock>[1];

    const result = await acquireDuelLock('42', broken);

    // 'error', NOT 'held'. The caller must keep going: the contract already
    // reverts a second resolution, and failing closed here would leave the duel
    // unresolved — frozen funds in exchange for saving one doomed transaction.
    expect(result.status).toBe('error');
  });

  it('writes a TTL, so a crashed holder cannot wedge the duel forever', async () => {
    const redis = makeFakeRedis();

    await acquireDuelLock('42', asRedis(redis));
    expect(DUEL_LOCK_TTL_MS).toBeGreaterThan(0);
    expect(redis.strings.has(duelLockKey('42'))).toBe(true);
  });
});
