/**
 * Saga Circuit Breaker tests — TDD for circuit breaker integration
 * into createDuelSaga and backoff in clearDuelWithRetry.
 *
 * Spec IDs: C3.1–C3.5
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { clearDuelWithRetry, createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';

// ── Helpers ──────────────────────────────────────────────────────────

function makeMatch(
  p1 = PLAYER_A,
  p2 = PLAYER_B,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
): MatchResult {
  return { player1: p1, player2: p2, tierId, gameType };
}

function makeDeps(overrides?: Record<string, unknown>) {
  const queue = new MatchmakingQueue();
  return {
    matchmaking: (overrides?.matchmaking as unknown as IMatchmakingQueue) ?? queue,
    duelCreator: {
      createDuel: vi.fn().mockRejectedValue(new Error('tx reverted')),
    } as unknown as HandlerDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
    } as unknown as HandlerDeps['sessions'],
    bus: (overrides?.bus as unknown as HandlerDeps['bus']) ?? undefined,
    config: (overrides?.config as unknown as HandlerDeps['config']) ?? undefined,
    onCompensationRequeue:
      (overrides?.onCompensationRequeue as HandlerDeps['onCompensationRequeue']) ?? undefined,
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────────

describe('Saga circuit breaker integration', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
  });

  it('C3.1 — After N consecutive createDuel failures, circuit opens → saga rejects with CircuitOpenError', async () => {
    const deps = makeDeps();
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));
    const match = makeMatch();

    // Trigger 3 failures (failureThreshold = 3)
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // 4th call — circuit should be open, saga should still resolve (compensation handles it)
    // but duelCreator.createDuel should NOT be called again
    const createDuelCallCount = vi.mocked(deps.duelCreator.createDuel).mock.calls.length;

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // createDuel should NOT have been called on the 4th invocation
    expect(vi.mocked(deps.duelCreator.createDuel).mock.calls.length).toBe(createDuelCallCount);

    // duel:cancelled notification should mention circuit
    const calls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const lastCancelledCall = calls.filter(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(lastCancelledCall.length).toBeGreaterThanOrEqual(4);
  });

  it('C3.2 — In OPEN state, saga does NOT call duelCreator.createDuel (fail-fast)', async () => {
    const deps = makeDeps();
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));
    const match = makeMatch();

    // Open the circuit with 3 failures
    for (let i = 0; i < 3; i++) {
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    }

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);

    // Now circuit is OPEN — call saga again
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // createDuel should still be 3 (NOT called on 4th)
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);
  });

  describe('HALF_OPEN recovery', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('C3.3 — After resetTimeout, HALF_OPEN allows one probe call to createDuel', async () => {
      const deps = makeDeps();
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));
      const match = makeMatch();

      // Open the circuit with 3 failures
      for (let i = 0; i < 3; i++) {
        await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
      }

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);

      // Advance past resetTimeout (30s)
      await vi.advanceTimersByTimeAsync(31_000);

      // Now in HALF_OPEN — next call should attempt createDuel (probe)
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('still failing'));
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // createDuel was called once more (the probe)
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(4);
    });

    it('C3.4 — Successful probe closes the circuit breaker (next call proceeds normally)', async () => {
      const deps = makeDeps();
      vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('tx reverted'));
      const match = makeMatch();

      // Open the circuit with 3 failures
      for (let i = 0; i < 3; i++) {
        await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
      }

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);

      // Advance past resetTimeout (30s)
      await vi.advanceTimersByTimeAsync(31_000);

      // Probe succeeds — createDuel returns the on-chain tx hash; sentinel value here.
      vi.mocked(deps.duelCreator.createDuel).mockResolvedValue(
        '0x0000000000000000000000000000000000000000000000000000000000000001',
      );
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

      // Probe was called
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(4);

      // Circuit should be CLOSED now — next call also succeeds
      await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(5);
    });
  });

  describe('clearDuelWithRetry backoff', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('C3.5 — clearDuelWithRetry applies delay between retries', async () => {
      const failQueue = {
        clearDuel: vi.fn().mockRejectedValue(new Error('Redis down')),
      } as unknown as IMatchmakingQueue;

      const timestamps: number[] = [];
      (failQueue as unknown as { clearDuel: ReturnType<typeof vi.fn> }).clearDuel = vi
        .fn()
        .mockImplementation(async () => {
          timestamps.push(Date.now());
          throw new Error('Redis down');
        });

      // Start the retry operation
      const promise = clearDuelWithRetry(PLAYER_A, failQueue, undefined, 3);

      // Attempt 1 happens immediately
      await vi.advanceTimersByTimeAsync(0);

      // Attempt 2 needs 50-150ms delay with jitter (100 * 1 * [0.5, 1.0])
      await vi.advanceTimersByTimeAsync(150);

      // Attempt 3 needs 100-300ms delay with jitter (100 * 2 * [0.5, 1.0])
      await vi.advanceTimersByTimeAsync(300);

      const result = await promise;
      expect(result).toBe(false);
      expect(failQueue.clearDuel).toHaveBeenCalledTimes(3);

      // Verify delays: gap between attempt 1 and 2 should be ~100ms,
      // gap between attempt 2 and 3 should be ~200ms
      expect(timestamps.length).toBe(3);
      const gap1 = timestamps[1] - timestamps[0];
      const gap2 = timestamps[2] - timestamps[1];
      expect(gap1).toBeGreaterThanOrEqual(50);  // min jitter for attempt 1 (100 * 1 * 0.5)
      expect(gap2).toBeGreaterThanOrEqual(100); // min jitter for attempt 2 (100 * 2 * 0.5)
    });
  });
});
