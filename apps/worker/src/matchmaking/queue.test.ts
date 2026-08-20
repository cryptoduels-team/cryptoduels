/**
 * Matchmaking queue tests — FIFO pairing, mutual exclusion, queue management.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Arbitrary } from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import { MatchmakingQueue } from './queue.js';

describe('MatchmakingQueue', () => {
  let queue: MatchmakingQueue;

  beforeEach(() => {
    queue = new MatchmakingQueue();
  });

  describe('addPlayer', () => {
    it('adds a player to the queue and returns position', async () => {
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.position).toBe(1);
      }
    });

    it('rejects player already in queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      const result = await queue.addPlayer('0xaaa', 2, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('rejects player in active duel', async () => {
      // Simulate being in a duel by matching two players
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_DUEL');
      }
    });

    it('tracks total waiting count', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.getTotalWaiting()).toBe(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from the queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.removePlayer('0xaaa')).toBe(true);
      expect(await queue.isInQueue('0xaaa')).toBe(false);
    });

    it('returns false for player not in queue', async () => {
      expect(await queue.removePlayer('0xnonexistent')).toBe(false);
    });
  });

  describe('tryMatch', () => {
    it('matches first two players in same tier (FIFO)', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);

      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player1).toBe('0xaaa');
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player2).toBe('0xbbb');
    });

    it('returns null when fewer than 2 players', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
    });

    it('marks matched players as in duel', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      expect(await queue.isInDuel('0xaaa')).toBe(true);
      expect(await queue.isInDuel('0xbbb')).toBe(true);
    });

    it('does not cross-match different tiers', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(2, 0)).toBeNull();
    });

    it('does not cross-match different game types', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 1);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(1, 1)).toBeNull();
    });
  });

  describe('clearDuel', () => {
    it('allows player to rejoin queue after duel clears', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      await queue.clearDuel('0xaaa');
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
    });
  });

  // ── M3: clearDuel during grace period ───────────────────────────────

  describe('M3: clearDuel during grace period', () => {
    it('M3.1 — clearDuel while player is in grace period does not crash', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      // Player is in duel. Disconnect triggers grace period for queue, but inDuel is separate.
      // clearDuel just removes from inDuel set — should not throw even if player is in odd state.
      await queue.clearDuel('0xaaa');

      // Also calling clearDuel when not in duel at all should not throw
      await expect(queue.clearDuel('0xnonexistent' as `0x${string}`)).resolves.not.toThrow();
    });

    it('M3.2 — after clearDuel during grace, player can re-join queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      expect(await queue.isInDuel('0xaaa')).toBe(true);

      await queue.clearDuel('0xaaa');
      expect(await queue.isInDuel('0xaaa')).toBe(false);

      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
    });
  });

  describe('queueDepth', () => {
    it('returns correct depth per tier+gameType', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 2, 0);

      expect(await queue.queueDepth(1, 0)).toBe(2);
      expect(await queue.queueDepth(2, 0)).toBe(1);
      expect(await queue.queueDepth(3, 0)).toBe(0);
    });
  });

  describe('clear', () => {
    it('removes all players from all queues', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 1);
      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
      expect(await queue.getTotalInDuel()).toBe(0);
    });
  });

  // ── Property tests (P1, P2) ─────────────────────────────────────────

  describe('Property: tryMatch NEVER produces self-match (P1)', () => {
    it('P1 — random addresses always produce distinct player1 and player2', async () => {
      const fc = await import('fast-check');

      // Generate an arbitrary Ethereum-like address
      const arbAddr = fc.stringMatching(/^[0-9a-f]{40}$/).map((hex) => `0x${hex}` as `0x${string}`);

      await fc.assert(
        fc.asyncProperty(
          arbAddr,
          arbAddr,
          fc.constantFrom(0, 1, 2) as Arbitrary<0 | 1 | 2>,
          fc.constantFrom(1, 2, 3, 4, 5, 6),
          async (addr1, addr2, gameType, tierId) => {
            // Skip if same address generated
            if (addr1.toLowerCase() === addr2.toLowerCase()) return;

            const q = new MatchmakingQueue();
            await q.addPlayer(addr1, tierId, gameType);
            await q.addPlayer(addr2, tierId, gameType);
            const match = await q.tryMatch(tierId, gameType);

            expect(match).not.toBeNull();
            // CRITICAL: player1 and player2 must always be different
            // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
            expect(match!.player1).not.toBe(match!.player2);
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property: queue depth decreases by exactly 2 after match (P2)', () => {
    it('P2 — successful match always removes exactly 2 from queue', async () => {
      const fc = await import('fast-check');

      await fc.assert(
        fc.asyncProperty(
          // Generate 2-10 unique addresses
          fc.array(
            fc.stringMatching(/^[0-9a-f]{40}$/).map((hex) => `0x${hex}` as `0x${string}`),
            { minLength: 2, maxLength: 10 },
          ),
          fc.constantFrom(0, 1, 2) as Arbitrary<0 | 1 | 2>,
          fc.constantFrom(1, 2, 3),
          async (addresses, gameType, tierId) => {
            // Deduplicate addresses (case-insensitive)
            const seen = new Set<string>();
            const unique = addresses.filter((a) => {
              const lower = a.toLowerCase();
              if (seen.has(lower)) return false;
              seen.add(lower);
              return true;
            });
            if (unique.length < 2) return; // Need at least 2

            const q = new MatchmakingQueue();
            for (const addr of unique) {
              await q.addPlayer(addr, tierId, gameType);
            }

            const depthBefore = await q.queueDepth(tierId, gameType);
            const match = await q.tryMatch(tierId, gameType);

            if (match) {
              const depthAfter = await q.queueDepth(tierId, gameType);
              // Queue depth must decrease by EXACTLY 2
              expect(depthBefore - depthAfter).toBe(2);
            }
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  // ── #908: partner type is 0x${string} (compile-time contract) ─────────

  describe('#908: DuelEntry.partner typed contract', () => {
    it('stores valid Ethereum addresses as partners (behavioral contract)', async () => {
      const addrA = '0xabcdef0123456789abcdef0123456789abcdef01' as `0x${string}`;
      const addrB = '0x1234567890abcdef1234567890abcdef12345678' as `0x${string}`;

      await queue.addPlayer(addrA, 1, 0);
      await queue.addPlayer(addrB, 1, 0);
      await queue.tryMatch(1, 0);

      // Access the internal inDuel map to verify partner format:
      // biome-ignore lint/suspicious/noExplicitAny: test accessing private member
      const inDuel: Map<string, any> = (queue as any).inDuel;
      const entry = inDuel.get(addrA);

      // Partner is stored as a valid Ethereum address
      // After fix: the TypeScript type enforces this via `0x${string}` contract
      expect(entry).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
      expect(entry!.partner.startsWith('0x')).toBe(true);
      // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
      expect(entry!.partner.length).toBe(42);
      // biome-ignore lint/style/noNonNullAssertion: test — verified defined above
      expect(entry!.partner).toBe(addrB);
    });

    it('addPlayer accepts undefined gameType', async () => {
      const result = await queue.addPlayer('0xaaa', 1, undefined as GameType | undefined);
      expect(result.success).toBe(true);
    });

    it('tryMatch with undefined gameType resolves a concrete game', async () => {
      await queue.addPlayer('0xaaa', 1, undefined);
      await queue.addPlayer('0xbbb', 1, undefined);

      const match = await queue.tryMatch(1, undefined);

      expect(match).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — verify non-null above
      expect(match!.gameType).toBeTypeOf('number');
      // Must be a valid instant game type (0, 1, or 2)
      expect([0, 1, 2]).toContain(match!.gameType);
    });

    it('tryMatch with undefined groups both players in the instant bucket', async () => {
      await queue.addPlayer('0xaaa', 1, undefined);
      await queue.addPlayer('0xbbb', 1, undefined);

      // Queue depth should be 2 (both in same "instant" bucket)
      expect(await queue.queueDepth(1, undefined)).toBe(2);

      // Matching them returns a concrete gameType
      const match = await queue.tryMatch(1, undefined);
      expect(match).not.toBeNull();
      expect(match!.gameType).toBeTypeOf('number');
    });
  });
});

describe('MatchmakingQueue.getDuelPartner', () => {
  it('returns partner address after tryMatch', async () => {
    const q = new MatchmakingQueue();
    await q.addPlayer('0xaaa', 1, undefined);
    await q.addPlayer('0xbbb', 1, undefined);
    await q.tryMatch(1, undefined);

    const partner = await q.getDuelPartner('0xaaa');
    expect(partner).toBe('0xbbb');
  });

  it('returns null when player has no active duel', async () => {
    const q = new MatchmakingQueue();
    const partner = await q.getDuelPartner('0xaaa');
    expect(partner).toBeNull();
  });
});
