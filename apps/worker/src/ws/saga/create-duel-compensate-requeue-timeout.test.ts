/**
 * Create Duel Saga — compensate() onRequeuedTimeout tests (RED).
 *
 * These tests VERIFY THAT `onRequeuedTimeout` IS CALLED after each successful
 * `addPlayer` in the compensation path. They must FAIL with the current codebase
 * because SagaDeps has no `onRequeuedTimeout` field yet.
 *
 * Bug H2: compensate() re-enqueues players but never rearracks the queue timeout,
 * violating the anti-starvation invariant (matchmaking-engine §15).
 *
 * Expected failures (RED):
 *   - TS2339 / TS2345: 'onRequeuedTimeout' does not exist on type 'SagaDeps'
 *   - Runtime: deps.onRequeuedTimeout is not a function (if type checked away)
 */

import { describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';
import { compensate } from './create-duel-compensate.js';

describe('compensate — onRequeuedTimeout after addPlayer (H2 / RED)', () => {
  /**
   * REQ.1 — Both players requeued successfully: onRequeuedTimeout called for p1 AND p2.
   *
   * INV: each successful addPlayer MUST trigger a timeout restart for that player.
   * Failure mode: onRequeuedTimeout never defined → compile error or TypeError at runtime.
   */
  it('REQ.1 — both addPlayer success → onRequeuedTimeout called for both players', async () => {
    const queue = new MatchmakingQueue();
    const onRequeuedTimeout = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onRequeuedTimeout,
    } as unknown as Partial<HandlerDeps>);

    // Force createDuel to fail so the saga enters the compensate() path.
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('on-chain failed'));

    await compensate(makeMatch(), COIN_FLIP, TIER_1, deps, new Error('boom'));

    // Both players must have been requeued with their original tier and game.
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).toHaveBeenCalledTimes(2);
  });

  /**
   * REQ.2 — Partial requeue (only p1 succeeds): onRequeuedTimeout called SOLO for p1.
   *
   * INV: timeout restart is per-player, not batched. A requeued player must get
   * their timeout restarted regardless of the other player's outcome.
   * Failure mode: callback not called at all → player stranded in queue with no timer.
   */
  it('REQ.2 — partial requeue (p1 success, p2 fail) → onRequeuedTimeout called ONLY for p1', async () => {
    const queue = new MatchmakingQueue();
    const onRequeuedTimeout = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onRequeuedTimeout,
    } as unknown as Partial<HandlerDeps>);

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    // Mock addPlayer: succeed for call #1 (p1), fail for call #2 (p2).
    // Capture the real implementation before replacing addPlayer to avoid infinite recursion.
    const realAddPlayer = queue.addPlayer.bind(queue);
    let calls = 0;
    queue.addPlayer = vi.fn(async (addr, tier, game) => {
      calls++;
      if (calls === 1) {
        return realAddPlayer(addr, tier, game);
      }
      return {
        success: false,
        errorCode: 'ALREADY_IN_DUEL',
        errorMessage: 'simulated fail',
      } as const;
    });

    await compensate(makeMatch(), COIN_FLIP, TIER_1, deps, new Error('boom'));

    // Only the requeued player gets their timeout restarted.
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).not.toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).toHaveBeenCalledTimes(1);
  });

  /**
   * REQ.3 — Both addPlayer calls fail: onRequeuedTimeout NOT called.
   *
   * INV: no requeue → no timeout restart. Calling restart for a player that is NOT
   * back in the queue would be a resource leak (timer firing on an absent session).
   * Failure mode: callback called when it shouldn't → spurious timeout notification.
   */
  it('REQ.3 — both addPlayer fail → onRequeuedTimeout NOT called', async () => {
    const queue = new MatchmakingQueue();
    const onRequeuedTimeout = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onRequeuedTimeout,
    } as unknown as Partial<HandlerDeps>);

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    // Both addPlayer calls always fail.
    queue.addPlayer = vi.fn(async () =>
      Promise.resolve({
        success: false,
        errorCode: 'ALREADY_IN_QUEUE',
        errorMessage: 'both fail',
      } as const),
    );

    await compensate(makeMatch(), COIN_FLIP, TIER_1, deps, new Error('boom'));

    expect(onRequeuedTimeout).not.toHaveBeenCalled();
  });

  /**
   * REQ.4 — onRequeuedTimeout absent (undefined): compensate completes normally.
   *
   * INV: optional callback MUST never throw when absent, matching the existing
   * onCompensationRequeue?.() optional chaining pattern.
   * Failure mode: TypeError if the call is non-optional and deps lacks the field.
   */
  it('REQ.4 — absent onRequeuedTimeout (undefined) → compensate does not throw', async () => {
    const deps = makeDeps(); // no onRequeuedTimeout

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    // Must NOT throw — the optional chaining guard must hold.
    await expect(
      compensate(makeMatch(), COIN_FLIP, TIER_1, deps, new Error('boom')),
    ).resolves.toBeUndefined();
  });

  /**
   * REQ.5 — onRequeuedTimeout callback throws: compensate completes for the other
   * player. A single callback failure must NOT abort the compensation flow.
   *
   * INV: each requeue step is independent — a thrown callback must be caught and
   * logged but never propagate (consistent with the existing try/catch pattern).
   * Failure mode: uncaught exception aborts p2 requeue, leaving a player in inDuel.
   */
  it('REQ.5 — onRequeuedTimeout throws on second call → compensate still completes', async () => {
    const queue = new MatchmakingQueue();
    let callCount = 0;
    const onRequeuedTimeout = vi.fn(() => {
      callCount++;
      if (callCount === 2) throw new Error('callback boom');
    });
    const deps = makeDeps({
      matchmaking: queue,
      onRequeuedTimeout,
    } as unknown as Partial<HandlerDeps>);

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    // p2 addPlayer always fails → p2 never requeued → only p1's callback fires.
    // Capture the real implementation before replacing addPlayer to avoid infinite recursion.
    const realAddPlayer = queue.addPlayer.bind(queue);
    let addCalls = 0;
    queue.addPlayer = vi.fn(async (addr, tier, game) => {
      addCalls++;
      if (addCalls === 1) return realAddPlayer(addr, tier, game);
      return {
        success: false,
        errorCode: 'ALREADY_IN_DUEL',
        errorMessage: 'simulated fail',
      } as const;
    });

    // compensate must not propagate the callback error.
    await expect(
      compensate(makeMatch(), COIN_FLIP, TIER_1, deps, new Error('boom')),
    ).resolves.toBeUndefined();

    // p1 callback fired before the exception.
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).toHaveBeenCalledTimes(1);
  });
});