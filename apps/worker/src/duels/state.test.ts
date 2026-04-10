/**
 * Duel state manager tests — tracking, resolution, cancellation.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { beforeEach, describe, expect, it } from 'vitest';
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

      // biome-ignore lint/style/noNonNullAssertion: test — duel existence verified by addDuel above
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

      // biome-ignore lint/style/noNonNullAssertion: test — duel existence verified by addDuel above
      const duel = manager.getDuel('1')!;
      expect(duel.winner).toBe('0xaaa'); // First resolution wins
    });

    it('allows resolve to override CANCELLED duel (late VRF callback)', () => {
      manager.addDuel(makeDuel());
      manager.cancelDuel('1');
      // Late VRF callback arrives after timeout cancellation
      manager.resolveDuel('1', '0xaaa' as `0x${string}`, 12345n);

      // biome-ignore lint/style/noNonNullAssertion: test — duel existence verified by addDuel above
      const duel = manager.getDuel('1')!;
      expect(duel.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel.winner).toBe('0xaaa');
      expect(duel.seed).toBe(12345n);
    });

    it('warns on unknown duel ID', () => {
      // Should not throw
      manager.resolveDuel('999', '0xaaa' as `0x${string}`, 12345n);
    });
  });

  describe('cancelDuel', () => {
    it('updates status to CANCELLED', () => {
      manager.addDuel(makeDuel());
      manager.cancelDuel('1');

      // biome-ignore lint/style/noNonNullAssertion: test — duel existence verified by addDuel above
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
      // biome-ignore lint/style/noNonNullAssertion: test — active verified to have length 1 above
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
  });
});
