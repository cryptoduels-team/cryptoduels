/**
 * Create Duel Saga — timeout and config-driven timeout tests.
 *
 * This file covers:
 *   S1: Saga timeout (S1.1–S1.4)
 *   Config-driven saga timeout (ST.1–ST.3)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

describe('createDuelSaga — timeout', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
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

      // createDuel returns a promise that never resolves on its own. It is
      // rejected after the assertions (abort-ready for the leak detector) —
      // the saga wrapper has already settled via timeout compensation.
      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      // Put both players in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance past the default timeout (120s)
      await vi.advanceTimersByTimeAsync(121_000);

      // Saga should have resolved (not hung forever)
      await sagaPromise;

      // Compensation should have been triggered
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);

      // duel:cancelled notification sent
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    it('S1.2 — after saga timeout, subsequent saga succeeds normally', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // First saga: createDuel never resolves (settled at teardown, after asserts)
      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValueOnce(hang);

      const match1 = makeMatch();
      const saga1 = createDuelSaga(match1, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(121_000);
      await saga1;

      // Second saga: createDuel succeeds normally — sentinel tx hash.
      vi.mocked(deps.duelCreator.createDuel).mockResolvedValueOnce(
        '0x0000000000000000000000000000000000000000000000000000000000000001',
      );

      // Re-add players and match again
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match2 = makeMatch();
      const saga2Promise = createDuelSaga(match2, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(1_000);
      await saga2Promise;

      // Second saga should have called createDuel successfully
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    it('S1.2b — saga timeout default is 120s not 45s', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance to 90s — should NOT have timed out yet (default is 120s)
      await vi.advanceTimersByTimeAsync(90_000);

      // Players should STILL be inDuel
      expect(await queue.isInDuel(PLAYER_1)).toBe(true);
      expect(await queue.isInDuel(PLAYER_2)).toBe(true);

      // Now advance past the 120s default
      await vi.advanceTimersByTimeAsync(31_000);
      await sagaPromise;

      // NOW compensation should have triggered
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    it('S1.3 — timeout compensation clears inDuel for both players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      // Put both players in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      // Confirm they are inDuel before timeout
      expect(await queue.isInDuel(PLAYER_1)).toBe(true);
      expect(await queue.isInDuel(PLAYER_2)).toBe(true);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(121_000);
      await sagaPromise;

      // After timeout compensation, neither should be inDuel
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    it('S1.4 — timeout compensation re-queues both players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(121_000);
      await sagaPromise;

      // Both players should be back in the queue
      expect(await queue.isInQueue(PLAYER_1)).toBe(true);
      expect(await queue.isInQueue(PLAYER_2)).toBe(true);

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });
  });

  describe('Config-driven saga timeout', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // ── ST.1: Custom sagaTimeoutMs overrides default ──────────────────
    it('ST.1 — custom sagaTimeoutMs: 2000 → saga times out at 2s', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({
        matchmaking: queue,
        config: { sagaTimeoutMs: 2_000 } as unknown as HandlerDeps['config'],
      });

      // createDuel returns a promise that never resolves on its own
      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      // Put both players in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance 2.5s — past the custom 2s timeout
      await vi.advanceTimersByTimeAsync(2_500);
      await sagaPromise;

      // Compensation should have been triggered — both players cleared
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);

      // duel:cancelled sent
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    // ── ST.2: sagaTimeoutMs undefined → falls back to 120s default ─────
    it('ST.2 — sagaTimeoutMs undefined (no config) → saga does NOT time out before 120s', async () => {
      const queue = new MatchmakingQueue();
      // Config without sagaTimeoutMs — the saga reads `deps.config?.sagaTimeoutMs ?? 120_000`
      const deps = makeDeps({
        matchmaking: queue,
        config: {} as unknown as HandlerDeps['config'],
      });

      let hangReject!: (err: unknown) => void;
      const hang = new Promise<never>((_, reject) => {
        hangReject = reject;
      });
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance 90s — should NOT have timed out yet (default is 120s)
      await vi.advanceTimersByTimeAsync(90_000);

      // Players should STILL be inDuel (saga has not timed out)
      expect(await queue.isInDuel(PLAYER_1)).toBe(true);
      expect(await queue.isInDuel(PLAYER_2)).toBe(true);

      // Now advance past the 120s default
      await vi.advanceTimersByTimeAsync(31_000);
      await sagaPromise;

      // NOW compensation should have triggered
      expect(await queue.isInDuel(PLAYER_1)).toBe(false);
      expect(await queue.isInDuel(PLAYER_2)).toBe(false);

      hangReject(new Error('teardown'));
      await Promise.resolve();
    });

    // ── ST.3: bus undefined → no CompensationEscalation, compensation still works ──
    it('ST.3 — bus undefined in clearDuelWithRetry → no CompensationEscalation emitted, compensation still works', async () => {
      const { clearDuelWithRetry } = await import('./create-duel-saga.js');
      const queue = new MatchmakingQueue();

      // Put player in duel state
      await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(await queue.isInDuel(PLAYER_1)).toBe(true);

      // clearDuel that always throws — will exhaust retries
      const alwaysFailQueue = {
        clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
      } as unknown as IMatchmakingQueue;

      // Call with bus = undefined — should not throw
      // clearDuelWithRetry now has backoff delays, so advance fake timers
      const resultPromise = clearDuelWithRetry(PLAYER_1, alwaysFailQueue, undefined);
      await vi.advanceTimersByTimeAsync(500); // enough for all backoff delays
      const result = await resultPromise;

      // Returns false (retries exhausted) but does NOT crash
      expect(result).toBe(false);

      // clearDuel was called 3 times (default maxRetries)
      expect(alwaysFailQueue.clearDuel).toHaveBeenCalledTimes(3);
    });
  });
});
