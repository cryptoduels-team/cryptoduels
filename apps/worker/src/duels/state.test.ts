/**
 * Duel state manager tests — tracking, resolution, cancellation.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureWideEvents } from '../__tests__/factories/wide-event-capture.js';
import { drawSeedKey } from './duel-draw-seed-key.js';
import { DuelStateManager, WorkerDuelStatus } from './state.js';

function makeDuel(overrides?: Partial<Parameters<DuelStateManager['addDuel']>[0]>) {
  return {
    duelId: 1n,
    player1: '0xaaa' as `0x${string}`,
    player2: '0xbbb' as `0x${string}`,
    gameType: 0 as GameType,
    tierId: 1,
    entryAmount: 1_000_000n,
    status: WorkerDuelStatus.ACTIVE,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
    ...overrides,
  };
}

describe('DuelStateManager', () => {
  let manager: DuelStateManager;

  beforeEach(() => {
    manager = new DuelStateManager();
  });

  describe('scanRedisPendingDrawSeeds', () => {
    /**
     * Minimal ioredis-compatible mock that only exposes the methods needed
     * by `scanRedisPendingDrawSeeds`: scan, hgetall, del.
     */
    function makeRedisMock(scanResponses: Array<[number | string, string[]]>) {
      let scanIndex = 0;
      return {
        scan: async (_cursor: string | number, ..._args: string[]): Promise<[string, string[]]> => {
          const resp = scanResponses[scanIndex++];
          return [String(resp[0]), resp[1]];
        },
        hgetall: async (_key: string) => ({
          replayHash:
            '0x000000000000000000000000000000000000000000000000000000000000dead' as `0x${string}`,
          requestedAt: String(Date.now()),
        }),
        del: async (_key: string) => 1,
      } as unknown as import('ioredis').Redis;
    }

    it('SCAN: first call returns a non-zero cursor, second call returns "0"', async () => {
      const redis = makeRedisMock([
        ['1', [drawSeedKey('42')]],
        ['0', []],
      ]);
      const managerWithRedis = new DuelStateManager({ redis });

      const results = await managerWithRedis.scanRedisPendingDrawSeeds();
      expect(results).toHaveLength(1);
      expect(results[0]!.duelId).toBe('42');
    });

    it('SCAN: loop terminates when cursor comes back as number 0', async () => {
      // Mock that returns numeric 0 (some environments may do this).
      const redis = makeRedisMock([
        ['1', [drawSeedKey('7')]],
        [0, []],
      ]);
      const managerWithRedis = new DuelStateManager({ redis });

      const results = await managerWithRedis.scanRedisPendingDrawSeeds();
      expect(results).toHaveLength(1);
      expect(results[0]!.duelId).toBe('7');
    });
  });

  describe('setPendingDrawSeed → getPendingDrawSeed (Redis branch)', () => {
    /**
     * Hash-backed fake: hset(field|object, value) writes into a per-key store
     * and hgetall returns exactly what was written — a real durability seam.
     */
    function makeHashRedisMock() {
      const store = new Map<string, Record<string, string>>();
      const redis = {
        hset: async (
          key: string,
          fieldOrObject: string | Record<string, string>,
          value?: string,
        ) => {
          const entry = store.get(key) ?? {};
          if (typeof fieldOrObject === 'string') entry[fieldOrObject] = String(value);
          else Object.assign(entry, fieldOrObject);
          store.set(key, entry);
          return 1;
        },
        hgetall: async (key: string) => store.get(key),
        expire: async () => true,
        del: async (key: string) => (store.delete(key) ? 1 : 0),
      } as unknown as import('ioredis').Redis;
      return { redis, store };
    }

    it('persists requestedAt so a Redis-only read (post-restart / cross-instance) returns the record', async () => {
      const { redis, store } = makeHashRedisMock();
      const manager = new DuelStateManager({ redis });
      const hash = `0x${'ab'.repeat(32)}` as `0x${string}`;

      await manager.setPendingDrawSeed('42', hash);

      // Both fields must land in Redis — the Redis-only readers
      // (getPendingDrawSeed, duel-draw-seed-recovery.ts) require requestedAt
      // for the TTL check; without it a cross-process read returns undefined.
      const written = store.get(drawSeedKey('42'))!;
      expect(written.replayHash).toBe(hash);
      expect(written.requestedAt).toBeDefined();

      // Force the Redis branch: wipe the in-memory map (restart / other instance).
      (manager as unknown as { pendingDrawSeed: Map<string, unknown> }).pendingDrawSeed.clear();
      const rec = await manager.getPendingDrawSeed('42');
      expect(rec?.replayHash).toBe(hash);
      expect(rec?.requestedAt).toBeLessThanOrEqual(Date.now());
    });
  });

  describe('addDuel', () => {
    it('tracks a new duel', () => {
      manager.addDuel(makeDuel());
      expect(manager.trackedCount).toBe(1);
      expect(manager.getDuel('1')).toBeDefined();
    });
  });

  describe('resolveDuel', () => {
    it('updates status to RESOLVED with winner and seed', () => {
      manager.addDuel(makeDuel());
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 12345n);

      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel.winner).toBe('0xaaa');
      expect(duel.seed).toBe(12345n);
      expect(duel.resolvedAt).not.toBeNull();
    });

    it('ignores resolve for already-RESOLVED duel', () => {
      manager.addDuel(makeDuel());
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 12345n);
      // Try resolving again — already RESOLVED, should be ignored
      manager.resolveDuel('1', '0xbbb' as `0x${string}`, 99999n);

      const duel = manager.getDuel('1')!;
      expect(duel.winner).toBe('0xaaa'); // First resolution wins
    });

    it('allows resolve to override CANCELLED duel (late VRF callback)', () => {
      manager.addDuel(makeDuel());
      manager.cancelDuel('1');
      // Late VRF callback arrives after timeout cancellation
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 12345n);

      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel.winner).toBe('0xaaa');
      expect(duel.seed).toBe(12345n);
    });

    it('warns on unknown duel ID', () => {
      const capture = captureWideEvents();
      try {
        // Resolving an unknown duel must be visible in the logs and must not create it.
        manager.resolveDuel('999', '0xaaa' as `0x${string}`, 12345n);

        expect(capture.fields('warn', 'duel:resolve_unknown')).toEqual([
          expect.objectContaining({ duelId: '999' }),
        ]);
        expect(manager.getDuel('999')).toBeUndefined();
      } finally {
        capture.stop();
      }
    });
  });

  describe('cancelDuel', () => {
    it('updates status to CANCELLED', () => {
      manager.addDuel(makeDuel());
      manager.cancelDuel('1');

      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.CANCELLED);
    });
  });

  describe('VRF tracking', () => {
    it('tracks and retrieves VRF request IDs', () => {
      manager.trackVrfRequest('0xrequest', '1');
      expect(manager.getDuelByVrfRequest('0xrequest')).toBe('1');
    });

    it('clears VRF tracking', () => {
      manager.trackVrfRequest('0xrequest', '1');
      manager.clearVrfRequest('0xrequest');
      expect(manager.getDuelByVrfRequest('0xrequest')).toBeUndefined();
    });
  });

  describe('getActiveDuels', () => {
    it('returns only active duels', () => {
      manager.addDuel(makeDuel({ duelId: 1n }));
      manager.addDuel(makeDuel({ duelId: 2n }));
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 123n);

      const active = manager.getActiveDuels();
      expect(active).toHaveLength(1);
      expect(active[0]!.duelId).toBe(2n);
    });
  });

  describe('cleanup', () => {
    it('removes old resolved duels', () => {
      // Add a duel that is already resolved with resolvedAt in the past
      manager.addDuel(
        makeDuel({
          duelId: 1n,
          status: WorkerDuelStatus.RESOLVED,
          winner: '0xaaa' as `0x${string}`,
          seed: 123n,
          resolvedAt: Date.now() - 2 * 60 * 60 * 1000, // 2 hours ago
        }),
      );

      manager.cleanup(60 * 60 * 1000); // 1 hour max age
      expect(manager.trackedCount).toBe(0);
    });

    it('keeps active duels regardless of age', () => {
      manager.addDuel(makeDuel({ duelId: 1n }));
      manager.cleanup(0); // Even with 0 max age
      expect(manager.trackedCount).toBe(1);
    });

    it('S.1 — GCs VRF tracking entries pointing to duels no longer in the map', () => {
      // Add a duel, track 2 VRF requests, resolve+age past cutoff so cleanup
      // removes the duel; the orphan VRF entries must be GC'd in the same pass.
      manager.addDuel(
        makeDuel({
          duelId: 1n,
          status: WorkerDuelStatus.RESOLVED,
          winner: '0xaaa' as `0x${string}`,
          seed: 1n,
          resolvedAt: Date.now() - 60_000,
        }),
      );
      manager.trackVrfRequest('0xreq-a', '1');
      manager.trackVrfRequest('0xreq-b', '1');
      // Sanity: VRF tracked before cleanup
      expect(manager.pendingVrfCount).toBe(2);

      manager.cleanup(30_000); // 30s cutoff → duel evicted, orphans GC'd
      expect(manager.trackedCount).toBe(0);
      expect(manager.pendingVrfCount).toBe(0);
    });
  });

  describe('cancelDuel — unknown id', () => {
    it('S.2 — cancelDuel on a never-tracked id is a no-op (only warns)', () => {
      // Should NOT throw; trackedCount stays 0
      manager.cancelDuel('999');
      expect(manager.trackedCount).toBe(0);
    });
  });

  describe('getVrfRequestsForDuel', () => {
    it('S.3 — returns [] when no VRF requests reference the duelId', () => {
      manager.trackVrfRequest('0xreq-1', 'other-duel');
      expect(manager.getVrfRequestsForDuel('1')).toEqual([]);
    });

    it('S.4 — returns all request IDs registered against the same duelId', () => {
      manager.trackVrfRequest('0xreq-1', '1');
      manager.trackVrfRequest('0xreq-2', '1');
      manager.trackVrfRequest('0xreq-other', 'other');
      const requests = manager.getVrfRequestsForDuel('1').sort();
      expect(requests).toEqual(['0xreq-1', '0xreq-2']);
    });
  });

  describe('clearPlayerDuels', () => {
    const player = '0xPLAYER000000000000000000000000000000000a' as `0x${string}`;
    const opponent = '0xopp000000000000000000000000000000000000b' as `0x${string}`;

    it('S.5 — removes ACTIVE duels involving the player (case-insensitive)', () => {
      manager.addDuel(makeDuel({ duelId: 1n, player1: player, player2: opponent }));
      manager.addDuel(makeDuel({ duelId: 2n, player1: opponent, player2: player }));
      // Pass address in different case than stored — must still match
      manager.clearPlayerDuels(player.toLowerCase() as `0x${string}`);
      expect(manager.trackedCount).toBe(0);
    });

    it("S.6 — does NOT remove duels that don't involve the player", () => {
      manager.addDuel(
        makeDuel({
          duelId: 3n,
          player1: opponent,
          player2: '0xthird0000000000000000000000000000000000c' as `0x${string}`,
        }),
      );
      manager.clearPlayerDuels(player);
      expect(manager.trackedCount).toBe(1);
    });

    it('S.7 — keeps RESOLVED/CANCELLED duels even if player is involved (only ACTIVE evicted)', () => {
      manager.addDuel(makeDuel({ duelId: 4n, player1: player, player2: opponent }));
      manager.resolveDuel('4', player, 7n);
      manager.clearPlayerDuels(player);
      // Resolved duel preserved — only ACTIVE entries are stale-eligible
      expect(manager.trackedCount).toBe(1);
      expect(manager.getDuel('4')!.status).toBe(WorkerDuelStatus.RESOLVED);
    });
  });

  describe('onDuelResolved (rating settle hook)', () => {
    const ADDR_A = '0x00000000000000000000000000000000000000aa' as `0x${string}`;
    const ADDR_B = '0x00000000000000000000000000000000000000bb' as `0x${string}`;

    it('calls the hook with the duel players, the on-chain winner and skill=true', () => {
      const hook = vi.fn(async () => undefined);
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B, gameType: 3 }));

      manager.resolveDuel('1', ADDR_A, 0n);

      expect(hook).toHaveBeenCalledTimes(1);
      expect(hook).toHaveBeenCalledWith(ADDR_A, ADDR_B, ADDR_A, { isSkill: true, duelId: '1' });
    });

    it('reports the loser as winner for the second player', () => {
      const hook = vi.fn(async () => undefined);
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B, gameType: 3 }));

      manager.resolveDuel('1', ADDR_B, 0n);

      expect(hook).toHaveBeenCalledWith(ADDR_A, ADDR_B, ADDR_B, { isSkill: true, duelId: '1' });
    });

    it('marks instant games isSkill=false — the hook owner skips them', () => {
      const hook = vi.fn(async () => undefined);
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B, gameType: 0 }));

      manager.resolveDuel('1', ADDR_A, 0n);

      expect(hook).toHaveBeenCalledWith(ADDR_A, ADDR_B, ADDR_A, { isSkill: false, duelId: '1' });
    });

    it('double-resolve does not double-count (idempotent resolve ⇒ one hook call)', () => {
      const hook = vi.fn(async () => undefined);
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B }));

      manager.resolveDuel('1', ADDR_A, 0n);
      manager.resolveDuel('1', ADDR_B, 0n); // already RESOLVED → no-op

      expect(hook).toHaveBeenCalledTimes(1);
    });

    it('no hook registered → resolveDuel behaves exactly as before', () => {
      manager.addDuel(makeDuel());
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 12345n);

      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel.winner).toBe('0xaaa');
    });

    it('never fires for a resolve the hook cannot attribute: unknown duel or a winner that is neither player', () => {
      const hook = vi.fn(async () => undefined);
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B }));

      // Unknown duel: no players to attribute the win to.
      manager.resolveDuel('999', ADDR_A, 0n);
      // Tracked duel, placeholder winner (reconcile resolves with zeroAddress
      // when the on-chain tuple has no winner) — must not update ratings.
      manager.addDuel(makeDuel({ duelId: 2n, player1: ADDR_A, player2: ADDR_B }));
      manager.resolveDuel('2', '0x0000000000000000000000000000000000000000', 0n);

      expect(hook).not.toHaveBeenCalled();
    });

    it('a throwing hook never fails the settlement (best-effort contract)', () => {
      const hook = vi.fn(() => {
        throw new Error('redis down');
      });
      manager.onDuelResolved(hook);
      manager.addDuel(makeDuel({ player1: ADDR_A, player2: ADDR_B }));

      expect(() => manager.resolveDuel('1', ADDR_A, 0n)).not.toThrow();

      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel.winner).toBe(ADDR_A);
    });
  });
});
