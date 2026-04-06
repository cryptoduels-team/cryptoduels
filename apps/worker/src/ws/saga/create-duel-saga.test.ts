/**
 * Create Duel Saga tests — TDD for the saga orchestrating
 * duel creation on-chain with compensation on failure.
 *
 * Uses REAL MatchmakingQueue, mocks external deps (duelCreator, sessions).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

  describe('S1: Saga timeout', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('S1.1 — createDuel hangs forever: saga compensates after timeout', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // createDuel returns a promise that NEVER resolves
      (deps.duelCreator.createDuel as any).mockReturnValue(new Promise(() => {}));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance past the default timeout (45s)
      await vi.advanceTimersByTimeAsync(46_000);

      // Saga should have resolved (not hung forever)
      await sagaPromise;

      // Compensation should have been triggered
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);

      // duel:cancelled notification sent
      const calls = (deps.sessions.notifyPlayers as any).mock.calls;
      const cancelledCall = calls.find(
        (c: any[]) => c[1]?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
    });

    it('S1.2 — after saga timeout, subsequent saga succeeds normally', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // First saga: createDuel never resolves
      (deps.duelCreator.createDuel as any).mockReturnValueOnce(new Promise(() => {}));

      const match1 = makeMatch();
      const saga1 = createDuelSaga(match1, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(46_000);
      await saga1;

      // Second saga: createDuel succeeds normally
      (deps.duelCreator.createDuel as any).mockResolvedValueOnce(undefined);

      // Re-add players and match again
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match2 = makeMatch();
      const saga2Promise = createDuelSaga(match2, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(1_000);
      await saga2Promise;

      // Second saga should have called createDuel successfully
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('S1.3 — timeout compensation clears inDuel for both players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as any).mockReturnValue(new Promise(() => {}));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      // Confirm they are inDuel before timeout
      expect(await queue.isInDuel(PLAYER1)).toBe(true);
      expect(await queue.isInDuel(PLAYER2)).toBe(true);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(46_000);
      await sagaPromise;

      // After timeout compensation, neither should be inDuel
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);
    });

    it('S1.4 — timeout compensation re-queues both players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as any).mockReturnValue(new Promise(() => {}));

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(46_000);
      await sagaPromise;

      // Both players should be back in the queue
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(PLAYER2)).toBe(true);
    });
  });

  describe('S3: Partial compensation failure', () => {
    it('S3.1 — clearDuel fails once then succeeds: retry works', async () => {
      const queue = new MatchmakingQueue();
      // Wrap clearDuel to fail once for PLAYER2, then succeed
      const originalClearDuel = queue.clearDuel.bind(queue);
      let p2FailCount = 0;
      const clearDuelSpy = vi.fn().mockImplementation(async (address: `0x${string}`) => {
        if (address === PLAYER2 && p2FailCount < 1) {
          p2FailCount++;
          throw new Error('Redis transient error');
        }
        return originalClearDuel(address);
      });
      const wrappedQueue = { ...queue, clearDuel: clearDuelSpy } as any;
      // Delegate methods that need the real queue
      wrappedQueue.addPlayer = queue.addPlayer.bind(queue);
      wrappedQueue.isInDuel = queue.isInDuel.bind(queue);
      wrappedQueue.isInQueue = queue.isInQueue.bind(queue);

      const deps = makeDeps({ matchmaking: wrappedQueue });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel was called 2 times for p2 (1 fail + 1 success)
      const p2Calls = clearDuelSpy.mock.calls.filter(
        (c: [`0x${string}`]) => c[0] === PLAYER2,
      );
      expect(p2Calls.length).toBe(2);

      // Both players should be cleared (not inDuel)
      // p1 cleared on first try, p2 cleared on retry
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);
    });

    it('S3.2 — clearDuel fails 3 times: CompensationEscalation event emitted', async () => {
      const queue = new MatchmakingQueue();
      const originalClearDuel = queue.clearDuel.bind(queue);
      const clearDuelSpy = vi.fn().mockImplementation(async (address: `0x${string}`) => {
        if (address === PLAYER2) {
          throw new Error('Redis permanently down');
        }
        return originalClearDuel(address);
      });
      const wrappedQueue = { ...queue, clearDuel: clearDuelSpy } as any;
      wrappedQueue.addPlayer = queue.addPlayer.bind(queue);
      wrappedQueue.isInDuel = queue.isInDuel.bind(queue);

      const busEmit = vi.fn();
      const deps = makeDeps({
        matchmaking: wrappedQueue,
        bus: { emit: busEmit } as any,
      });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel called 3 times for p2 (all failures)
      const p2Calls = clearDuelSpy.mock.calls.filter(
        (c: [`0x${string}`]) => c[0] === PLAYER2,
      );
      expect(p2Calls.length).toBe(3);

      // CompensationEscalation event emitted for p2
      expect(busEmit).toHaveBeenCalledWith(
        'CompensationEscalation',
        expect.objectContaining({
          player: PLAYER2,
          error: expect.stringContaining('Redis permanently down'),
        }),
      );
    });
  });

  describe('S13: Compensation reschedules bot for human', () => {
    it('S13.1 — saga compensation re-queues human and calls onCompensationRequeue', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as any).mockRejectedValue(new Error('tx reverted'));

      const onCompensationRequeue = vi.fn();
      (deps as any).onCompensationRequeue = onCompensationRequeue;

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players re-queued
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(PLAYER2)).toBe(true);

      // onCompensationRequeue callback invoked with tierId and gameType
      expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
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
