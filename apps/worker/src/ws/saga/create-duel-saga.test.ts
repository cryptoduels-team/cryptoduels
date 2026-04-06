/**
 * Create Duel Saga tests — TDD for the saga orchestrating
 * duel creation on-chain with compensation on failure.
 *
 * Uses REAL MatchmakingQueue, mocks external deps (duelCreator, sessions).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createDuelSaga } from './create-duel-saga.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { HandlerDeps } from '../handlers.js';
import type { MatchResult } from '../../infra/interfaces.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const TIER_1 = 1;

// ── Mock factory ──────────────────────────────────────────────────────

function makeMatch(
  p1 = PLAYER1,
  p2 = PLAYER2,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
): MatchResult {
  return { player1: p1, player2: p2, tierId, gameType };
}

function makeDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  const queue = new MatchmakingQueue();
  return {
    matchmaking: overrides?.matchmaking ?? queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
    } as any,
    siweVerifier: {} as any,
    duelState: {} as any,
    config: {} as any,
    publicClient: {} as any,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga', () => {
  describe('Happy path', () => {
    it('S.1 — sends match:pending to both players, then calls duelCreator.createDuel', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // match:pending sent to both players
      expect(deps.sessions.notifyPlayers).toHaveBeenCalledWith(
        [PLAYER1, PLAYER2],
        expect.objectContaining({
          type: 'match:pending',
          payload: { gameType: COIN_FLIP, tier: TIER_1 },
        }),
      );

      // createDuel called with correct args
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1, PLAYER2, COIN_FLIP, TIER_1,
      );

      // match:pending was sent BEFORE createDuel
      const notifyOrder = (deps.sessions.notifyPlayers as any).mock.invocationCallOrder[0];
      const createOrder = (deps.duelCreator.createDuel as any).mock.invocationCallOrder[0];
      expect(notifyOrder).toBeLessThan(createOrder);
    });

    it('S.2 — on success, saga returns without error (event handled by processor)', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      // Should resolve without throwing
      await expect(
        createDuelSaga(match, COIN_FLIP, TIER_1, deps),
      ).resolves.toBeUndefined();
    });
  });

  describe('Failure + compensation', () => {
    it('S.3 — createDuel throws → compensation clears inDuel for BOTH players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state (simulating post-match, pre-createDuel)
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      const matched = await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(matched).not.toBeNull(); // both now inDuel

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // After compensation, neither player should be inDuel
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);
    });

    it('S.4 — createDuel throws → compensation re-queues BOTH players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('nonce too low'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players should be back in the queue
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(PLAYER2)).toBe(true);
    });

    it('S.5 — createDuel throws → compensation sends duel:cancelled to both players', async () => {
      const deps = makeDeps();
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('gas estimation failed'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Find the duel:cancelled call (second notifyPlayers call after match:pending)
      const calls = (deps.sessions.notifyPlayers as any).mock.calls;
      const cancelledCall = calls.find(
        (c: any[]) => c[1]?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
      expect(cancelledCall[0]).toEqual([PLAYER1, PLAYER2]);
      expect(cancelledCall[1].payload).toEqual(
        expect.objectContaining({
          reason: expect.stringContaining('re-queued'),
        }),
      );
    });

    it('S.6 — compensation itself fails → error logged, no crash', async () => {
      const queue = new MatchmakingQueue();
      // Make clearDuel throw to simulate compensation failure
      const badQueue = {
        ...queue,
        clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
        addPlayer: vi.fn().mockRejectedValue(new Error('Redis down')),
      } as any;
      const deps = makeDeps({ matchmaking: badQueue });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx failed'));

      const match = makeMatch();

      // Should NOT throw even if compensation fails
      await expect(
        createDuelSaga(match, COIN_FLIP, TIER_1, deps),
      ).resolves.toBeUndefined();
    });
  });

  describe('Edge cases', () => {
    it('S.7 — errorMsg extracts message from Error instances', async () => {
      const deps = makeDeps();
      const specificError = new Error('Specific tx failure reason');
      (deps.duelCreator.createDuel as any).mockRejectedValue(specificError);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // The duel:cancelled notification should contain the error context
      const calls = (deps.sessions.notifyPlayers as any).mock.calls;
      const cancelledCall = calls.find(
        (c: any[]) => c[1]?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
    });

    it('S.8 — errorMsg converts non-Error to String', async () => {
      const deps = makeDeps();
      // Throw a non-Error value
      (deps.duelCreator.createDuel as any).mockRejectedValue('raw string error');

      const match = makeMatch();

      // Should handle non-Error throws gracefully (no crash)
      await expect(
        createDuelSaga(match, COIN_FLIP, TIER_1, deps),
      ).resolves.toBeUndefined();
    });
  });
});
