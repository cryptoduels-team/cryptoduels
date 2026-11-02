/**
 * Checkpoint store — the "last processed block" must never move backwards.
 *
 * On restart the listener replays from this number. If the checkpoint could
 * regress, the worker re-processes blocks it already handled: duplicate deposits,
 * duplicate duel resolutions, double payments. The store therefore writes through
 * a set-if-greater Lua script, and that is a property of the datastore, not of the
 * TypeScript around it.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { RedisCheckpointStore } from './checkpoint-store.js';

const CHECKPOINT_KEY = 'worker:lastProcessedBlock';
const available = await probeWireRedis();

describe.skipIf(!available)('RedisCheckpointStore (wire)', () => {
  const wire = useWireRedis();

  it('returns 0n when nothing has been processed yet', async () => {
    const store = new RedisCheckpointStore(wire() as never);

    expect(await store.getLastProcessedBlock()).toBe(0n);
  });

  it('persists the block as a decimal string', async () => {
    const store = new RedisCheckpointStore(wire() as never);

    await store.setLastProcessedBlock(12_345_678n);

    expect(await wire().get(CHECKPOINT_KEY)).toBe('12345678');
    expect(await store.getLastProcessedBlock()).toBe(12_345_678n);
  });

  it('advances the checkpoint', async () => {
    const store = new RedisCheckpointStore(wire() as never);

    await store.setLastProcessedBlock(500n);
    await store.setLastProcessedBlock(900n);

    expect(await store.getLastProcessedBlock()).toBe(900n);
  });

  it('refuses to move backwards (a replay would re-process blocks)', async () => {
    const store = new RedisCheckpointStore(wire() as never);

    await store.setLastProcessedBlock(900n);
    await store.setLastProcessedBlock(500n);

    expect(await store.getLastProcessedBlock()).toBe(900n);
  });

  it('treats an identical block as a no-op', async () => {
    const store = new RedisCheckpointStore(wire() as never);

    await store.setLastProcessedBlock(900n);
    await store.setLastProcessedBlock(900n);

    expect(await store.getLastProcessedBlock()).toBe(900n);
  });

  it('survives a value written by a previous process', async () => {
    // The restarted worker reads what the dead one left: this is the whole point.
    await wire().set(CHECKPOINT_KEY, '777');
    const store = new RedisCheckpointStore(wire() as never);

    expect(await store.getLastProcessedBlock()).toBe(777n);
  });
});
