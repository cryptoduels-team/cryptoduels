/**
 * WebSocket message dedupe — one claim per (player, correlationId).
 *
 * A player double-clicking "join" sends the same message twice. Without an atomic
 * claim the worker runs the handler twice: two duel sagas, two operator
 * transactions, two pots escrowed for one match. The claim is SET NX EX, and NX
 * is the property that matters — it must be decided by Redis, not by a read
 * followed by a write.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { isDuplicateWsMessage } from './dedup.js';

const DEDUP_TTL_SECONDS = 300;
const available = await probeWireRedis();

describe.skipIf(!available)('isDuplicateWsMessage (wire)', () => {
  const wire = useWireRedis();

  it('lets the first message through', async () => {
    expect(await isDuplicateWsMessage(wire(), 'player-1', 'corr-abc')).toBe(false);
  });

  it('rejects the same (player, correlationId) the second time', async () => {
    const redis = wire();

    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');

    expect(await isDuplicateWsMessage(redis, 'player-1', 'corr-abc')).toBe(true);
  });

  it('treats a different correlationId as a new message', async () => {
    const redis = wire();
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');

    expect(await isDuplicateWsMessage(redis, 'player-1', 'corr-def')).toBe(false);
  });

  it('scopes the claim per player, not globally', async () => {
    const redis = wire();
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');

    expect(await isDuplicateWsMessage(redis, 'player-2', 'corr-abc')).toBe(false);
  });

  it('stores the claim with the documented TTL', async () => {
    const redis = wire();

    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');

    const ttl = await redis.ttl('ws:dedup:player-1:corr-abc');
    expect(ttl).toBeGreaterThan(DEDUP_TTL_SECONDS - 10);
    expect(ttl).toBeLessThanOrEqual(DEDUP_TTL_SECONDS);
  });

  it('releases the claim once it expires, so a late retry is accepted', async () => {
    const redis = wire();
    await isDuplicateWsMessage(redis, 'player-1', 'corr-abc');
    await redis.expire('ws:dedup:player-1:corr-abc', 0);

    expect(await isDuplicateWsMessage(redis, 'player-1', 'corr-abc')).toBe(false);
  });

  it('accepts exactly one of many concurrent duplicates (atomic NX)', async () => {
    const redis = wire();

    const results = await Promise.all(
      Array.from({ length: 10 }, () => isDuplicateWsMessage(redis, 'player-1', 'corr-race')),
    );

    expect(results.filter((isDup) => isDup === false)).toHaveLength(1);
    expect(results.filter((isDup) => isDup === true)).toHaveLength(9);
  });
});
