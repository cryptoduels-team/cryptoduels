/**
 * Wire-level test for the settlement consensus CAS Lua script.
 *
 * Why this file exists: the unit tests exercise the state machine (pure TS)
 * with a Map-backed store double. The CAS script itself (consensus.ts
 * `CONSENSUS_CAS_LUA`) is only proven here — executed for real against Redis.
 * A broken script (ARGV mismatch, wrong version field) would let two workers
 * interleave stale consensus writes; that is exactly the race the CAS exists
 * to close, so the script must be tested where it runs.
 *
 * Skips cleanly when no Redis is reachable (CI image without Redis still
 * passes; a developer with Memurai gets the real check).
 */

import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONSENSUS_CAS_LUA,
  type ConsensusRecord,
  ConsensusStore,
  settleConsensusKey,
} from './consensus.js';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

async function probeRedis(): Promise<boolean> {
  const url = new URL(REDIS_URL);
  return new Promise((resolve) => {
    const socket = new Socket();
    const fail = () => {
      socket.destroy();
      resolve(false);
    };
    socket.setTimeout(800);
    socket.once('error', fail);
    socket.once('timeout', fail);
    socket.connect(Number(url.port || 6379), url.hostname, () => {
      socket.end();
      resolve(true);
    });
  });
}

const REDIS_AVAILABLE = await probeRedis();
const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;

if (!REDIS_AVAILABLE) {
  console.warn(`[wire] Redis not reachable at ${REDIS_URL} — skipping the consensus CAS tests.`);
}

const runId = randomUUID().slice(0, 6);

describeIfRedis(`Wire-level — consensus CAS Lua (run ${runId})`, () => {
  // `!` — assigned in beforeAll, which always precedes the tests (the suite is
  // only registered as non-skipped when the probe succeeded).
  let redis!: Redis;
  let store!: ConsensusStore;
  let duelId!: bigint;
  let initialized = false;

  beforeAll(() => {
    redis = new Redis(REDIS_URL);
    store = new ConsensusStore({ redis, ttlSeconds: 60 });
    duelId = 900_000n + (BigInt('0x' + randomUUID().slice(0, 4)) % 1000n);
    initialized = true;
  });

  afterAll(async () => {
    // afterAll runs even when the suite is skipped — clean up only what we opened.
    if (!initialized) return;
    await redis.del(settleConsensusKey(duelId));
    await redis.quit();
  });

  it('creates the record on a fresh CAS and sets the TTL', async () => {
    const record: ConsensusRecord = {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      // A real 32-byte hash: load() re-validates the rehydrated value with
      // the wire shape (HGETALL is not a trusted boundary) — a malformed
      // stored hash degrades to null instead of riding a cast.
      replayHash: `0x${'ab'.repeat(32)}`,
      v: 1,
    };
    const ok = await store.save(duelId, null, record);
    expect(ok).toBe(true);
    const loaded = await store.load(duelId);
    expect(loaded).toEqual(record);
    const ttl = await redis.ttl(settleConsensusKey(duelId));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });

  it('a corrupt stored replayHash degrades to null with the record otherwise intact', async () => {
    // Plant a record whose hash field was corrupted out-of-band (R1 fix pin:
    // the load path re-validates; the submission later drops honestly).
    await redis.hset(settleConsensusKey(duelId), {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: 'not-a-hash',
      v: '2',
    });
    const loaded = await store.load(duelId);
    expect(loaded).not.toBeNull();
    expect(loaded?.replayHash).toBeNull();
    expect(loaded?.state).toBe('proposed');
    expect(loaded?.v).toBe(2);
    // Isolation: the planted garbage must not leak into later tests.
    await redis.del(settleConsensusKey(duelId));
  });

  it('a partially corrupt v (truncated parse) also degrades to null', async () => {
    await redis.hset(settleConsensusKey(duelId), {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: `0x${'ab'.repeat(32)}`,
      v: '2.5',
    });
    expect(await store.load(duelId)).toBeNull();
    // Isolation: the planted garbage must not leak into later tests.
    await redis.del(settleConsensusKey(duelId));
  });

  it('a non-numeric v degrades the whole record to null (CAS cannot proceed)', async () => {
    await redis.hset(settleConsensusKey(duelId), {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: `0x${'ab'.repeat(32)}`,
      v: 'garbage',
    });
    const loaded = await store.load(duelId);
    expect(loaded).toBeNull();
    // Isolation: the planted garbage must not leak into later tests.
    await redis.del(settleConsensusKey(duelId));
  });

  it('accepts a write when the expected version matches', async () => {
    // Self-contained seed: the corrupt-record tests above clean their key,
    // so this test must not depend on a record planted by an earlier one.
    const seeded: ConsensusRecord = {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: `0x${'ab'.repeat(32)}`,
      v: 1,
    };
    await redis.del(settleConsensusKey(duelId));
    expect(await store.save(duelId, null, seeded)).toBe(true);
    const current = (await store.load(duelId))!;
    const next: ConsensusRecord = { ...current, state: 'agreed', v: current.v + 1 };
    expect(await store.save(duelId, current, next)).toBe(true);
    expect(await store.load(duelId)).toEqual(next);
  });

  it('rejects a write when the expected version is stale (conflict)', async () => {
    const current = (await store.load(duelId))!;
    // Two concurrent writers computed from the SAME base version: only one wins.
    const a: ConsensusRecord = { ...current, state: 'agreed', v: current.v + 1 };
    const b: ConsensusRecord = { ...current, state: 'disagreed', v: current.v + 1 };
    const [r1, r2] = await Promise.all([
      store.save(duelId, current, a),
      store.save(duelId, current, b),
    ]);
    expect(r1 || r2).toBe(true); // at least one writer landed
    expect(r1 && r2).toBe(false); // they cannot both have won the CAS
    const final = await store.load(duelId);
    expect(['agreed', 'disagreed']).toContain(final!.state);
  });

  it('rejects a create-CAS when the key already exists', async () => {
    await store.save(duelId, null, {
      state: 'proposed',
      proposedBy: 'p2',
      winner: 'p2',
      replayHash: null,
      v: 1,
    });
    // (The previous test left a terminal record; a "fresh create" must conflict.)
    const current = await store.load(duelId);
    expect(current).not.toBeNull();
    const ok = await store.save(duelId, null, {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: null,
      v: 1,
    });
    expect(ok).toBe(false);
  });

  // JD-K-002 (ABA): the CAS must compare the FULL expected record, not just
  // v. After a reset+re-proposal the version restarts at 1 — a stale
  // transition computed from the DISCARDED record (same v, different content)
  // must lose, or it would attest a settlement nobody confirmed.
  it('ABA: a stale CAS with the same v but a different record content fails', async () => {
    const recordA: ConsensusRecord = {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: `0x${'ab'.repeat(32)}`,
      v: 1,
    };
    await redis.del(settleConsensusKey(duelId));
    expect(await store.save(duelId, null, recordA)).toBe(true);

    // Reset discards A (DEL); a new proposal B starts at v 1 again.
    expect(await store.save(duelId, recordA, null)).toBe(true);
    const recordB: ConsensusRecord = {
      state: 'proposed',
      proposedBy: 'p2',
      winner: 'p2',
      replayHash: `0x${'cd'.repeat(32)}`,
      v: 1,
    };
    expect(await store.save(duelId, null, recordB)).toBe(true);

    // Stale transition computed from A — same v1, different content. Must FAIL.
    const stale: ConsensusRecord = { ...recordA, state: 'agreed', v: 2 };
    expect(await store.save(duelId, recordA, stale)).toBe(false);
    // ...while B's own transition still succeeds.
    const bNext: ConsensusRecord = { ...recordB, state: 'agreed', v: 2 };
    expect(await store.save(duelId, recordB, bNext)).toBe(true);
    expect(await store.load(duelId)).toEqual(bNext);
  });

  it('deletes on a reset CAS and rejects a stale delete', async () => {
    const current = (await store.load(duelId))!;
    expect(await store.save(duelId, current, null)).toBe(true);
    expect(await store.load(duelId)).toBeNull();
    // A stale delete (wrong base version, key now absent) must not succeed.
    const stale: ConsensusRecord = { ...current, v: current.v };
    expect(await store.save(duelId, stale, null)).toBe(false);
  });

  it('the raw script returns 0 (conflict) for an expected-record mismatch', async () => {
    // Direct script check: proves the ARGV contract (expected state,
    // proposedBy, winner, replayHash, v first, then __DEL__ sentinel).
    const key = settleConsensusKey(duelId);
    await redis.del(key);
    await redis.hset(key, {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: '',
      v: '1',
    });
    // Same v, different expected content (ABA shape) → conflict.
    const stale = await redis.eval(
      CONSENSUS_CAS_LUA,
      1,
      key,
      'proposed',
      'p2',
      'p2',
      '',
      '1',
      '__DEL__',
      '60',
    );
    expect(stale).toBe(0);
    // Wrong version → conflict.
    const wrongV = await redis.eval(
      CONSENSUS_CAS_LUA,
      1,
      key,
      'proposed',
      'p1',
      'p1',
      '',
      '999',
      '__DEL__',
      '60',
    );
    expect(wrongV).toBe(0);
    const ok = await redis.eval(
      CONSENSUS_CAS_LUA,
      1,
      key,
      'proposed',
      'p1',
      'p1',
      '',
      '1',
      '__DEL__',
      '60',
    );
    expect(ok).toBe(1);
    expect(await redis.exists(key)).toBe(0);
  });

  it('re-issues EXPIRE on every save (re-report race protection)', async () => {
    const key = settleConsensusKey(duelId);
    await redis.hset(key, {
      state: 'proposed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: '',
      v: '1',
    });
    await redis.persist(key); // strip any TTL so the assertion measures the script
    await redis.eval(
      CONSENSUS_CAS_LUA,
      1,
      key,
      'proposed',
      'p1',
      'p1',
      '',
      '1',
      'state',
      'agreed',
      'proposedBy',
      'p1',
      'winner',
      'p1',
      'replayHash',
      '',
      'v',
      '2',
      '60',
    );
    const ttl = await redis.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
    await redis.del(key);
  });
});
