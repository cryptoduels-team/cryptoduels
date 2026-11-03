/**
 * reconcileQueues — the sweep that finds players the chain and the queue
 * disagree about.
 *
 * A player can be stuck "in a duel" on-chain while still sitting in the
 * in-memory queue: after a crash, a partial saga, or an operator tx that landed
 * without the worker noticing. They would never be matched (the queue thinks
 * they are busy) and never see why. Reconciliation reads the queued addresses
 * from Redis, asks the chain, and removes the disagreements.
 *
 * The chain read is a boundary here (it is stubbed as a client object, the same
 * shape viem exposes); the player hashes are real Redis keys.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { MatchmakingQueue } from './queue.js';
import { reconcileQueues } from './queue-reconcile.js';
import { PLAYER_KEY } from './redis-queue-keys.js';
import { addrAAA, addrBBB, addrCCC } from './test-addresses.js';

const VAULT = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const MAX_ADDRESSES_PER_CYCLE = 200;

const available = await probeWireRedis();

type ReadContract = (opts: { functionName: string; args?: readonly unknown[] }) => Promise<unknown>;

/** The chain is the boundary: stubbed as the client object, never as a module. */
const publicClientWith = (readContract: ReadContract): PublicClient =>
  ({ readContract }) as unknown as PublicClient;

describe.skipIf(!available)('reconcileQueues (wire)', () => {
  const wire = useWireRedis();

  const seedQueuedPlayer = async (redis: Redis, address: string) => {
    await redis.hset(PLAYER_KEY(address.toLowerCase()), {
      tierId: '1',
      gameType: '0',
      joinedAt: String(Date.now()),
    });
  };

  it('returns zeros when Redis holds no queued addresses', async () => {
    const matchmaking = new MatchmakingQueue();

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => false),
      VAULT,
    );

    expect(result).toEqual({ scanned: 0, mismatches: 0, errors: 0 });
  });

  it('removes a player the chain reports as inDuel', async () => {
    const matchmaking = new MatchmakingQueue();
    await seedQueuedPlayer(wire(), addrAAA);
    await matchmaking.addPlayer(addrAAA, 1, 0);

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => true),
      VAULT,
    );

    expect(result).toEqual({ scanned: 1, mismatches: 1, errors: 0 });
    expect(await matchmaking.isInQueue(addrAAA)).toBe(false);
  });

  it('keeps a player the chain reports as free', async () => {
    const matchmaking = new MatchmakingQueue();
    await seedQueuedPlayer(wire(), addrAAA);
    await matchmaking.addPlayer(addrAAA, 1, 0);

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => false),
      VAULT,
    );

    expect(result).toEqual({ scanned: 1, mismatches: 0, errors: 0 });
    expect(await matchmaking.isInQueue(addrAAA)).toBe(true);
  });

  it('counts an RPC failure as an error and keeps the player queued', async () => {
    const matchmaking = new MatchmakingQueue();
    await seedQueuedPlayer(wire(), addrAAA);
    await matchmaking.addPlayer(addrAAA, 1, 0);

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => {
        throw new Error('RPC timeout');
      }),
      VAULT,
    );

    expect(result.errors).toBe(1);
    expect(result.scanned).toBe(0);
    expect(await matchmaking.isInQueue(addrAAA)).toBe(true);
  });

  it('scans at most MAX_ADDRESSES_PER_CYCLE addresses per pass', async () => {
    const matchmaking = new MatchmakingQueue();
    const pipeline = wire().pipeline();
    for (let i = 0; i < 250; i++) {
      const addr = `0x${i.toString(16).padStart(40, '0')}`;
      pipeline.hset(PLAYER_KEY(addr), { tierId: '1', gameType: '0', joinedAt: '1' });
      await matchmaking.addPlayer(addr as `0x${string}`, 1, 0);
    }
    await pipeline.exec();

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => false),
      VAULT,
    );

    expect(result.scanned).toBe(MAX_ADDRESSES_PER_CYCLE);
    expect(result.mismatches).toBe(0);
    expect(result.errors).toBe(0);
  });

  it('handles mismatches, agreements and RPC errors in the same pass', async () => {
    const matchmaking = new MatchmakingQueue();
    for (const addr of [addrAAA, addrBBB, addrCCC] as `0x${string}`[]) {
      await seedQueuedPlayer(wire(), addr);
      await matchmaking.addPlayer(addr, 1, 0);
    }

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async (opts) => {
        if (opts.functionName !== 'inDuel') return false;
        const address = opts.args?.[0] as string;
        if (address === addrCCC) throw new Error('RPC connection refused');
        return address === addrAAA;
      }),
      VAULT,
    );

    expect(result).toEqual({ scanned: 2, mismatches: 1, errors: 1 });
    expect(await matchmaking.isInQueue(addrAAA)).toBe(false);
    expect(await matchmaking.isInQueue(addrBBB)).toBe(true);
    expect(await matchmaking.isInQueue(addrCCC)).toBe(true);
  });

  it('finds nothing when only the in-memory queue has players', async () => {
    const matchmaking = new MatchmakingQueue();
    await matchmaking.addPlayer(addrAAA, 1, 0);

    const result = await reconcileQueues(
      matchmaking,
      wire(),
      publicClientWith(async () => false),
      VAULT,
    );

    expect(result.scanned).toBe(0);
  });
});
