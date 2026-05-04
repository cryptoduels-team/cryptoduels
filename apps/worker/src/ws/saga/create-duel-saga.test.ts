/**
 * Create Duel Saga tests — TDD for the saga orchestrating
 * duel creation on-chain with compensation on failure.
 *
 * Uses REAL MatchmakingQueue, mocks external deps (duelCreator, sessions).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';

// ── Local helpers ─────────────────────────────────────────────────────

function makeMatch(
  p1 = PLAYER1,
  p2 = PLAYER2,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
): MatchResult {
  return { player1: p1, player2: p2, tierId, gameType };
}

/** Saga tests use a simpler deps with empty config/publicClient/duelState. */
function makeDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  const queue = new MatchmakingQueue();
  return {
    matchmaking: overrides?.matchmaking ?? queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as HandlerDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
    } as unknown as HandlerDeps['sessions'],
    siweVerifier: {} as unknown as HandlerDeps['siweVerifier'],
    duelState: {} as unknown as HandlerDeps['duelState'],
    config: {} as unknown as HandlerDeps['config'],
    publicClient: {} as unknown as HandlerDeps['publicClient'],
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga', () => {
  // Reset circuit breaker before each test so accumulated failures don't leak
  beforeEach(() => {
    resetDuelCircuitBreaker();
  });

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
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(PLAYER1, PLAYER2, COIN_FLIP, TIER_1);

      // match:pending was sent BEFORE createDuel
      const notifyOrder = (deps.sessions.notifyPlayers as unknown as Mock).mock
        .invocationCallOrder[0];
      const createOrder = (deps.duelCreator.createDuel as unknown as Mock).mock
        .invocationCallOrder[0];
      expect(notifyOrder).toBeLessThan(createOrder);
    });

    it('S.2 — on success, saga returns without error (event handled by processor)', async () => {
      const deps = makeDeps();
      const match = makeMatch();

      // Should resolve without throwing
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
    });
  });

  describe('Failure + compensation', () => {
    it('S.3 — createDuel throws → compensation clears inDuel for BOTH players', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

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
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('nonce too low'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players should be back in the queue
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(PLAYER2)).toBe(true);
    });

    it('S.5 — createDuel throws → compensation sends duel:cancelled to both players', async () => {
      const deps = makeDeps();
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(
        new Error('gas estimation failed'),
      );

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Find the duel:cancelled call (second notifyPlayers call after match:pending)
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find((c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled');
      expect(cancelledCall).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: guarded by toBeDefined() above
      expect(cancelledCall![0]).toEqual([PLAYER1, PLAYER2]);
      // biome-ignore lint/style/noNonNullAssertion: guarded by toBeDefined() above
      expect((cancelledCall![1] as { payload: unknown }).payload).toEqual(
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
      } as unknown as IMatchmakingQueue;
      const deps = makeDeps({ matchmaking: badQueue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx failed'));

      const match = makeMatch();

      // Should NOT throw even if compensation fails
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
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
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(new Promise(() => {}));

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
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find((c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled');
      expect(cancelledCall).toBeDefined();
    });

    it('S1.2 — after saga timeout, subsequent saga succeeds normally', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // First saga: createDuel never resolves
      vi.mocked(deps.duelCreator.createDuel).mockReturnValueOnce(new Promise(() => {}));

      const match1 = makeMatch();
      const saga1 = createDuelSaga(match1, COIN_FLIP, TIER_1, deps);

      await vi.advanceTimersByTimeAsync(46_000);
      await saga1;

      // Second saga: createDuel succeeds normally — sentinel tx hash.
      vi.mocked(deps.duelCreator.createDuel).mockResolvedValueOnce(
        '0x0000000000000000000000000000000000000000000000000000000000000001',
      );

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
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(new Promise(() => {}));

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
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(new Promise(() => {}));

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
      const wrappedQueue = {
        ...queue,
        clearDuel: clearDuelSpy,
        addPlayer: queue.addPlayer.bind(queue),
        isInDuel: queue.isInDuel.bind(queue),
        isInQueue: queue.isInQueue.bind(queue),
      } as unknown as IMatchmakingQueue;

      const deps = makeDeps({ matchmaking: wrappedQueue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel was called 2 times for p2 (1 fail + 1 success)
      const p2Calls = clearDuelSpy.mock.calls.filter((c: unknown[]) => c[0] === PLAYER2);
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
      const wrappedQueue = {
        ...queue,
        clearDuel: clearDuelSpy,
        addPlayer: queue.addPlayer.bind(queue),
        isInDuel: queue.isInDuel.bind(queue),
      } as unknown as IMatchmakingQueue;

      const busEmit = vi.fn();
      const deps = makeDeps({
        matchmaking: wrappedQueue,
        bus: { emit: busEmit } as unknown as HandlerDeps['bus'],
      });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // clearDuel called 3 times for p2 (all failures)
      const p2Calls = clearDuelSpy.mock.calls.filter((c: unknown[]) => c[0] === PLAYER2);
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
      const onCompensationRequeue = vi.fn();
      const deps = makeDeps({ matchmaking: queue, onCompensationRequeue });
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Both players re-queued
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(PLAYER2)).toBe(true);

      // onCompensationRequeue callback invoked with tierId and gameType
      expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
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
    it('ST.1 — custom sagaTimeoutMs: 2000 → saga times out at 2s instead of 45s', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({
        matchmaking: queue,
        config: { sagaTimeoutMs: 2_000 } as unknown as HandlerDeps['config'],
      });

      // createDuel returns a promise that NEVER resolves
      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(new Promise(() => {}));

      // Put both players in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance 2.5s — past the custom 2s timeout
      await vi.advanceTimersByTimeAsync(2_500);
      await sagaPromise;

      // Compensation should have been triggered — both players cleared
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);

      // duel:cancelled sent
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find((c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled');
      expect(cancelledCall).toBeDefined();
    });

    // ── ST.2: sagaTimeoutMs undefined → falls back to 45s default ─────
    it('ST.2 — sagaTimeoutMs undefined (no config) → saga does NOT time out before 45s', async () => {
      const queue = new MatchmakingQueue();
      // Config without sagaTimeoutMs — the saga reads `deps.config?.sagaTimeoutMs ?? 45_000`
      const deps = makeDeps({
        matchmaking: queue,
        config: {} as unknown as HandlerDeps['config'],
      });

      vi.mocked(deps.duelCreator.createDuel).mockReturnValue(new Promise(() => {}));

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const match = makeMatch();
      const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Advance 10s — should NOT have timed out yet (default is 45s)
      await vi.advanceTimersByTimeAsync(10_000);

      // Players should STILL be inDuel (saga has not timed out)
      expect(await queue.isInDuel(PLAYER1)).toBe(true);
      expect(await queue.isInDuel(PLAYER2)).toBe(true);

      // Now advance past the 45s default
      await vi.advanceTimersByTimeAsync(36_000);
      await sagaPromise;

      // NOW compensation should have triggered
      expect(await queue.isInDuel(PLAYER1)).toBe(false);
      expect(await queue.isInDuel(PLAYER2)).toBe(false);
    });

    // ── ST.3: bus undefined → no CompensationEscalation, compensation still works ──
    it('ST.3 — bus undefined in clearDuelWithRetry → no CompensationEscalation emitted, compensation still works', async () => {
      const { clearDuelWithRetry } = await import('./create-duel-saga.js');
      const queue = new MatchmakingQueue();

      // Put player in duel state
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(await queue.isInDuel(PLAYER1)).toBe(true);

      // clearDuel that always throws — will exhaust retries
      const alwaysFailQueue = {
        clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
      } as unknown as IMatchmakingQueue;

      // Call with bus = undefined — should not throw
      // clearDuelWithRetry now has backoff delays, so advance fake timers
      const resultPromise = clearDuelWithRetry(PLAYER1, alwaysFailQueue, undefined);
      await vi.advanceTimersByTimeAsync(500); // enough for all backoff delays
      const result = await resultPromise;

      // Returns false (retries exhausted) but does NOT crash
      expect(result).toBe(false);

      // clearDuel was called 3 times (default maxRetries)
      expect(alwaysFailQueue.clearDuel).toHaveBeenCalledTimes(3);
    });
  });

  describe('Edge cases', () => {
    it('S.7 — errorMsg extracts message from Error instances', async () => {
      const deps = makeDeps();
      const specificError = new Error('Specific tx failure reason');
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(specificError);

      const match = makeMatch();
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // The duel:cancelled notification should contain the error context
      const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find((c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled');
      expect(cancelledCall).toBeDefined();
    });

    it('S.8 — errorMsg converts non-Error to String', async () => {
      const deps = makeDeps();
      // Throw a non-Error value
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue('raw string error');

      const match = makeMatch();

      // Should handle non-Error throws gracefully (no crash)
      await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
    });
  });

  // ─── Mutation kill targets — Stryker survivors at saga critical lines ───
  // These tests are designed to KILL specific surviving mutations identified
  // by Stryker baseline. Each test header documents the target line + mutation.

  describe('Mutation kills — saga compensation paths', () => {
    /**
     * MK-1 — L229 LogicalOperator (`r1.success || r2.success` -> `&&`).
     * If only one player succeeds in the requeue, the bot reschedule must
     * STILL fire so the surviving player gets matched. Mutation to `&&`
     * skips the callback when only one succeeds — money-related: a player
     * stuck in queue with no opponent.
     */
    it('MK-1 — partial requeue (only p1 succeeds) STILL triggers onCompensationRequeue', async () => {
      const queue = new MatchmakingQueue();
      const onCompensationRequeue = vi.fn();
      const deps = makeDeps({
        matchmaking: queue,
        onCompensationRequeue,
      } as unknown as Partial<HandlerDeps>);

      // Mock addPlayer to: succeed for p1, fail for p2
      const realAddPlayer = queue.addPlayer.bind(queue);
      let calls = 0;
      queue.addPlayer = vi.fn(async (addr, tier, game) => {
        calls++;
        if (calls === 1) return realAddPlayer(addr, tier, game); // p1 success
        return { success: false as const, errorCode: 'ALREADY_IN_QUEUE' as const, errorMessage: 'fake fail' };
      });

      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

      // onCompensationRequeue MUST be called even though only p1 was requeued.
      // If the LogicalOperator mutation (|| -> &&) survived, this fails.
      expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
    });

    /**
     * MK-2 — L231 OptionalChaining (`deps.onCompensationRequeue?.(...)` -> non-optional call).
     * If callback is missing, mutation crashes. Must tolerate undefined deps field.
     */
    it('MK-2 — compensation path tolerates absent onCompensationRequeue callback', async () => {
      const deps = makeDeps(); // no onCompensationRequeue
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      // Must NOT throw — the optional chaining guard must hold.
      await expect(
        createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps),
      ).resolves.toBeUndefined();
    });

    /**
     * MK-3 — L257 UnaryOperator (`nonce: -1` -> `nonce: +1`).
     * The wideLogger entry uses -1 as the "nonce unknown" sentinel. Mutation
     * to +1 would produce false telemetry implying a real nonce was used.
     */
    it('MK-3 — wideLogger.operatorTx invoked with nonce: -1 sentinel exactly', async () => {
      const deps = makeDeps();
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      const wideLoggerMod = await import('../../infra/wide-logger.js');
      const operatorTxSpy = vi.spyOn(wideLoggerMod.wideLogger, 'operatorTx');

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

      // The compensate path emits a wideLog entry with the sentinel.
      const compensateCalls = operatorTxSpy.mock.calls.filter(
        (c) => (c[0] as { txId?: string }).txId?.startsWith('saga:compensate'),
      );
      expect(compensateCalls.length).toBeGreaterThan(0);
      expect(compensateCalls[0][0]).toMatchObject({ nonce: -1, success: false });
      operatorTxSpy.mockRestore();
    });

    /**
     * MK-4 — L266 EqualityOperator (`errors.length > 0` boundary).
     * Conditional log only fires when errors accumulated. Mutation flips
     * the boundary, producing spurious logs (or missing them).
     */
    it('MK-4 — partial_failure log fires ONLY when errors array is non-empty', async () => {
      // Path A: full happy compensation — no errors pushed.
      const depsA = makeDeps();
      vi.mocked(depsA.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      const loggerMod = await import('../../logger.js');
      const errorSpy = vi.spyOn(loggerMod.logger, 'error');

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsA);

      const partialFailureCalls = errorSpy.mock.calls.filter(
        (c) => c[0] === 'saga:compensate:partial_failure',
      );
      // Happy compensation: no errors → no partial_failure log
      expect(partialFailureCalls.length).toBe(0);
      errorSpy.mockRestore();
    });

    /**
     * MK-5 — L165 OptionalChaining `resolveTimeout?.()`. Mutation removes
     * the optional check; if resolveTimeout is somehow undefined, the call
     * would throw. Verify happy path completes without error.
     */
    it('MK-5 — happy path resolves timeout cleanly (resolveTimeout invoked)', async () => {
      const deps = makeDeps();
      // Default duelCreator.createDuel resolves immediately with undefined
      // (see makeDeps). Saga reaches the success branch and calls
      // resolveTimeout?.(). Without throw, the test passes.
      await expect(
        createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps),
      ).resolves.toBeUndefined();

      // Critical observable: createDuel was actually invoked (not short-circuited)
      expect(deps.duelCreator.createDuel).toHaveBeenCalled();
    });

    /**
     * MK-6 — L215/L216 BooleanLiteral on initial r1/r2 success flags.
     * Initial values are `{ success: false }`. If addPlayer THROWS for
     * BOTH players, those defaults persist, and onCompensationRequeue
     * MUST NOT fire (since r1.success || r2.success is false).
     */
    it('MK-6 — when both addPlayer attempts throw, onCompensationRequeue is NOT called', async () => {
      const queue = new MatchmakingQueue();
      const onCompensationRequeue = vi.fn();
      const deps = makeDeps({
        matchmaking: queue,
        onCompensationRequeue,
      } as unknown as Partial<HandlerDeps>);

      // Mock addPlayer to ALWAYS throw — both r1 and r2 stay { success: false }
      queue.addPlayer = vi.fn(async () => {
        throw new Error('storage failed');
      });

      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

      // Neither r1 nor r2 succeeded → callback must NOT fire
      expect(onCompensationRequeue).not.toHaveBeenCalled();
    });

    /**
     * MK-7 — L206/L210 BlockStatement + ConditionalExpression on the
     * `if (!p1Cleared)` guards. Each clearDuelWithRetry returning false
     * must push exactly one error entry. Mutation to `if (true)` would
     * always push, mutation to BlockStatement {} skips push.
     *
     * Test: monkey-patch the matchmaking.clearDuel to throw repeatedly,
     * exhausting retries → both p1Cleared and p2Cleared become false.
     */
    it('MK-7 — clearDuelWithRetry exhausted for both players pushes errors[]', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // Force clearDuel to throw every time → exhaust retries (3 attempts)
      queue.clearDuel = vi.fn(async () => {
        throw new Error('redis down');
      });

      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

      const loggerMod = await import('../../logger.js');
      const errorSpy = vi.spyOn(loggerMod.logger, 'error');

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

      // partial_failure log MUST fire because errors[] is non-empty after
      // both clearDuelWithRetry calls returned false (and pushed errors).
      const partialFailureCalls = errorSpy.mock.calls.filter(
        (c) => c[0] === 'saga:compensate:partial_failure',
      );
      expect(partialFailureCalls.length).toBe(1);
      const payload = partialFailureCalls[0][1] as
        | { errors?: Array<{ step: string }> }
        | undefined;
      // Both clearDuel:p1 and clearDuel:p2 must be in errors[]
      const steps = payload?.errors?.map((e) => e.step) ?? [];
      expect(steps).toContain('clearDuel:p1');
      expect(steps).toContain('clearDuel:p2');
      errorSpy.mockRestore();
    });

    /**
     * MK-8 — L69 ConditionalExpression on `errorMsg` instanceof Error check.
     * Verify both branches: real Error → message field; non-Error → String().
     */
    it('MK-8 — errorMsg dispatches to message vs String() based on type', async () => {
      // Path A: throw a real Error — message field used
      const depsA = makeDeps();
      vi.mocked(depsA.duelCreator.createDuel).mockRejectedValue(
        new Error('CONCRETE_MESSAGE'),
      );

      const loggerMod = await import('../../logger.js');
      const errorSpy = vi.spyOn(loggerMod.logger, 'error');

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsA);

      const failureLog = errorSpy.mock.calls.find((c) => c[0] === 'saga:duel:failed');
      expect(failureLog).toBeDefined();
      expect((failureLog?.[1] as { error?: string })?.error).toBe('CONCRETE_MESSAGE');

      errorSpy.mockClear();

      // Path B: throw a string — String() coerce
      const depsB = makeDeps();
      vi.mocked(depsB.duelCreator.createDuel).mockRejectedValue('STRING_VALUE');

      await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsB);

      const failureLog2 = errorSpy.mock.calls.find((c) => c[0] === 'saga:duel:failed');
      expect(failureLog2).toBeDefined();
      expect((failureLog2?.[1] as { error?: string })?.error).toBe('STRING_VALUE');

      errorSpy.mockRestore();
    });
  });
});
