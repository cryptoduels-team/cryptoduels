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
  const actual = await vi.importActual('viem') as Record<string, unknown>;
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

      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      expect(result.scanned).toBe(0);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('mismatch: on-chain inDuel → remove from queue', async () => {
      // Pre-populate the Redis queue with player info hashes
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set('cryptoduels:mm:player:0xaaa', new Map([
        ['tierId', '1'],
        ['gameType', '0'],
        ['joinedAt', Date.now().toString()],
      ]));

      // Also add player to in-memory queue so removePlayer can find them
      const r1 = await matchmaking.addPlayer('0xaaa', 1, 0);
      expect(r1.success).toBe(true);

      // Mock on-chain inDuel returns true for 0xaaa
      readContractSpy.mockImplementation(async (opts) => {
        if (opts.functionName === 'inDuel') {
          return true; // on-chain says inDuel
        }
        return false;
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      expect(result.scanned).toBe(1);
      expect(result.mismatches).toBe(1);
      expect(result.errors).toBe(0);

      // Verify the player was removed from the in-memory queue
      const inQueue = await matchmaking.isInQueue('0xaaa');
      expect(inQueue).toBe(false);
    });

    it('no mismatch: on-chain not inDuel — no removal', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set('cryptoduels:mm:player:0xaaa', new Map([
        ['tierId', '1'],
        ['gameType', '0'],
        ['joinedAt', Date.now().toString()],
      ]));

      // Also add player to in-memory queue
      await matchmaking.addPlayer('0xaaa', 1, 0);

      // on-chain inDuel returns false — no mismatch
      readContractSpy.mockImplementation(async (opts) => {
        if (opts.functionName === 'inDuel') {
          return false;
        }
        return false;
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      expect(result.scanned).toBe(1);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('RPC failure — graceful degradation (skip, no crash)', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };
      store._store.hashes.set('cryptoduels:mm:player:0xaaa', new Map([
        ['tierId', '1'],
        ['gameType', '0'],
        ['joinedAt', Date.now().toString()],
      ]));

      await matchmaking.addPlayer('0xaaa', 1, 0);

      // Mock RPC failure
      readContractSpy.mockRejectedValue(new Error('RPC timeout'));

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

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
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      // Should have scanned at most MAX_ADDRESSES_PER_CYCLE (200)
      expect(result.scanned).toBe(200);
      expect(result.mismatches).toBe(0);
      expect(result.errors).toBe(0);
    });

    it('mixed: some mismatches, some OK, some RPC errors', async () => {
      const store = redis as unknown as { _store: { hashes: Map<string, Map<string, string>> } };

      for (const addr of ['0xaaa', '0xbbb', '0xccc'] as `0x${string}`[]) {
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
        if (arg === '0xccc') {
          throw new Error('RPC connection refused');
        }
        return arg === '0xaaa';
      });

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      expect(result.scanned).toBe(2); // 2 succeeded, 1 failed (scanned++ only on success)
      expect(result.mismatches).toBe(1);
      expect(result.errors).toBe(1);
    });

    it('in-memory queue only (no Redis) — no reconciliation', async () => {
      await matchmaking.addPlayer('0xaaa', 1, 0);

      const mockPublicClient = { readContract: readContractSpy } as unknown as PublicClient;
      const result = await reconcileQueues(
        matchmaking,
        redis,
        mockPublicClient,
        vaultAddress,
      );

      // No mm:player:* keys in Redis → no queued addresses found
      expect(result.scanned).toBe(0);
    });
  });
});