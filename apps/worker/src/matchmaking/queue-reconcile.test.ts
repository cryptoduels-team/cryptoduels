/**
 * Queue reconciliation tests — PR7.
 *
 * Verifies that reconcileQueues correctly:
 * 1. Scans Redis mm:player:* keys for queued addresses
 * 2. Checks on-chain inDuel status
 * 3. Removes players who are on-chain inDuel but still in queue (mismatches)
 * 4. Handles RPC failures gracefully (skip, don't crash)
 * 5. No-ops when there are no queued addresses
 *
 * Pattern: RED → GREEN.
 */

import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { MatchmakingQueue } from './queue.js';
import { reconcileQueues } from './queue-reconcile.js';
import { addrAAA, addrBBB, addrCCC } from './test-addresses.js';

// Stub the logger to silence output during tests
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Stub viem for on-chain inDuel reads
vi.mock('viem', async () => {
  const actual = (await vi.importActual('viem')) as Record<string, unknown>;
  return { ...actual, zeroAddress: '0x0000000000000000000000000000000000000000' };
});

describe('reconcileQueues (PR7)', () => {
  let redis: Redis;
  let matchmaking: MatchmakingQueue;
  let readContractSpy: ReturnType<typeof vi.fn>;
  let vaultAddress: `0x${string}`;

  beforeEach(() => {
    redis = createMockRedis() as unknown as Redis;
    matchmaking = new MatchmakingQueue();
    vaultAddress = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    readContractSpy = vi.fn();
  });

  afterEach(() => {
    redis.disconnect();
    vi.clearAllMocks();
  });

  describe('reconcileQueues', () => {
    it('no queued addresses — returns zeros', async () => {
      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;

      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(result.scanned).toBe(0);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('mismatch: on-chain inDuel → remove from queue', async () => {
      // Pre-populate the Redis queue with player info hashes
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set(
        'cryptoduels:mm:player:' + addrAAA,
        new Map([
          ['tierId', '1'],
          ['gameType', '0'],
          ['joinedAt', Date.now().toString()],
        ]),
      );

      // Also add player to in-memory queue so removePlayer can find them
      const r1 = await matchmaking.addPlayer(addrAAA, 1, 0);
      expect(r1.success).toBe(true);

      // Mock on-chain inDuel returns true for 0xaaa
      readContractSpy.mockImplementation(async (opts) => {
        if (opts.functionName === 'inDuel') {
          return true; // on-chain says inDuel
        }
        return false;
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(result.scanned).toBe(1);
      expect(result.mismatches).toBe(1);
      expect(result.errors).toBe(0);

      // Verify the player was removed from the in-memory queue
      const inQueue = await matchmaking.isInQueue(addrAAA);
      expect(inQueue).toBe(false);
    });

    it('no mismatch: on-chain not inDuel — no removal', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set(
        'cryptoduels:mm:player:' + addrAAA,
        new Map([
          ['tierId', '1'],
          ['gameType', '0'],
          ['joinedAt', Date.now().toString()],
        ]),
      );

      // Also add player to in-memory queue
      await matchmaking.addPlayer(addrAAA, 1, 0);

      // on-chain inDuel returns false — no mismatch
      readContractSpy.mockImplementation(async (opts) => {
        if (opts.functionName === 'inDuel') {
          return false;
        }
        return false;
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(result.scanned).toBe(1);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('RPC failure — graceful degradation (skip, no crash)', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set(
        'cryptoduels:mm:player:' + addrAAA,
        new Map([
          ['tierId', '1'],
          ['gameType', '0'],
          ['joinedAt', Date.now().toString()],
        ]),
      );

      await matchmaking.addPlayer(addrAAA, 1, 0);

      // Mock RPC failure
      readContractSpy.mockRejectedValue(new Error('RPC timeout'));

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      // Should NOT crash — errors counted, worker continues
      expect(result.errors).toBe(1);
      // scanned may be 0 or 1 depending on error timing, but errors > 0
      expect(result.scanned).toBeLessThanOrEqual(1);
    });

    it('multiple addresses — only scans up to MAX_ADDRESSES_PER_CYCLE', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      for (let i = 0; i < 250; i++) {
        const addr = `0x${i.toString(16).padStart(40, '0')}` as `0x${string}`;
        store._store.hashes.set(
          `cryptoduels:mm:player:${addr}`,
          new Map([
            ['tierId', '1'],
            ['gameType', '0'],
            ['joinedAt', Date.now().toString()],
          ]),
        );
        // Add to in-memory queue
        await matchmaking.addPlayer(addr, 1, 0);
      }

      readContractSpy.mockResolvedValue(false);

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      // Should have scanned at most MAX_ADDRESSES_PER_CYCLE (200)
      expect(result.scanned).toBe(200);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('mixed: some mismatches, some OK, some RPC errors', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };

      for (const addr of [addrAAA, addrBBB, addrCCC] as `0x${string}`[]) {
        store._store.hashes.set(
          `cryptoduels:mm:player:${addr}`,
          new Map([
            ['tierId', '1'],
            ['gameType', '0'],
            ['joinedAt', Date.now().toString()],
          ]),
        );
        await matchmaking.addPlayer(addr, 1, 0);
      }

      // 0xaaa: on-chain inDuel=true (mismatch)
      // 0xbbb: on-chain inDuel=false (OK)
      // 0xccc: RPC error (skip)
      readContractSpy.mockImplementation(async (opts) => {
        if (opts.functionName !== 'inDuel') return false;
        const arg = opts.args?.[0] as string;
        if (arg === addrCCC) {
          throw new Error('RPC connection refused');
        }
        return arg === addrAAA;
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(result.scanned).toBe(2); // 2 succeeded, 1 failed (scanned++ only on success)
      expect(result.mismatches).toBe(1);
      expect(result.errors).toBe(1);
    });

    it('in-memory queue only (no Redis) — no reconciliation', async () => {
      await matchmaking.addPlayer(addrAAA, 1, 0);

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      // No mm:player:* keys in Redis → no queued addresses found
      expect(result.scanned).toBe(0);
    });
  });

  describe('reconcileQueues — the inDuel set is reconciled against the chain', () => {
    // The set is only ever added to (a pair is made) and removed from (a duel
    // ends). Anything left in it is a promise the worker cannot keep: the address
    // cannot queue again, and the bot refuses to play. It used to be skipped
    // whenever the queue was empty, which is exactly when it hurts most.

    it('RC-1 — removes an address the chain says is not in a duel', async () => {
      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      // The chain says "not in a duel" for every address.
      readContractSpy.mockResolvedValue(false);
      await redis.sadd('cryptoduels:mm:induel', addrAAA);

      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(await redis.sismember('cryptoduels:mm:induel', addrAAA)).toBe(0);
      expect(result.mismatches).toBeGreaterThanOrEqual(0);
    });

    it('RC-2 — keeps an address the chain says IS in a duel', async () => {
      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      readContractSpy.mockResolvedValue(true);
      await redis.sadd('cryptoduels:mm:induel', addrAAA);

      await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(await redis.sismember('cryptoduels:mm:induel', addrAAA)).toBe(1);
    });

    it('RC-3 — reconciles the set even when the queue is empty', async () => {
      // The regression: with no queued address the function returned early and
      // never looked at the set, so a stale entry survived forever.
      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      readContractSpy.mockResolvedValue(false);
      await redis.sadd('cryptoduels:mm:induel', addrBBB);

      const result = await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(await redis.sismember('cryptoduels:mm:induel', addrBBB)).toBe(0);
      expect(readContractSpy).toHaveBeenCalled();
    });

    it('RC-4 — an RPC failure skips the address instead of clearing it', async () => {
      // Clearing on a failed read would free a player who is genuinely in a duel,
      // and two players in one duel is how money gets lost.
      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      readContractSpy.mockRejectedValue(new Error('rpc down'));
      await redis.sadd('cryptoduels:mm:induel', addrCCC);

      await reconcileQueues(matchmaking, redis, mockPublicClient, vaultAddress);

      expect(await redis.sismember('cryptoduels:mm:induel', addrCCC)).toBe(1);
    });
  });
});
