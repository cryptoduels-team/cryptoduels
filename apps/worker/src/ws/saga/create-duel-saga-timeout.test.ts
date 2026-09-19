/**
 * Create Duel Saga — timeout and config-driven timeout tests.
 *
 * This file covers:
 *   VRF.1 — createDuel hangs: saga compensates after vrfTimeoutMs (300s default)
 *   VRF.2 — subsequent saga succeeds normally after compensation
 *   VRF.3 — compensation clears inDuel for both players
 *   VRF.4 — compensation re-queues both players
 *   ST.1 — custom vrfTimeoutMs overrides default 300s
 *   ST.2 — vrfTimeoutMs defaults to 300_000 when config doesn't specify it
 *   ST.3 — bus undefined in clearDuelWithRetry → no CompensationEscalation,
 *          compensation still works
 *
 * Note: the saga has NO general "saga timeout". The only timeout is on the
 * VRF step (submitCreateDuel via withAbortTimeout), which reads
 * `vrfTimeoutMs` from config (default: 300_000 = 5 min).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── VRF.1–VRF.4: default vrfTimeoutMs (300s) ─────────────────────────

describe('createDuelSaga — VRF timeout (300s default)', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('VRF.1 — createDuel hangs forever: saga compensates after vrfTimeoutMs (300s)', async () => {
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

    // Advance past the default vrfTimeoutMs (300s)
    await vi.advanceTimersByTimeAsync(301_000);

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

  it('VRF.2 — after VRF timeout, subsequent saga succeeds normally', async () => {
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

    await vi.advanceTimersByTimeAsync(301_000);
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

  it('VRF.3 — VRF timeout default is 300s, NOT 120s or 45s', async () => {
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

    // Advance to 120s — should NOT have timed out yet (default is 300s)
    await vi.advanceTimersByTimeAsync(120_000);

    // Players should STILL be inDuel
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    // Now advance past 300s
    await vi.advanceTimersByTimeAsync(181_000);
    await sagaPromise;

    // NOW compensation should have triggered
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });

  it('VRF.4 — timeout compensation clears inDuel for both players', async () => {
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

    await vi.advanceTimersByTimeAsync(301_000);
    await sagaPromise;

    // After timeout compensation, neither should be inDuel
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });

  it('VRF.5 — timeout compensation re-queues both players', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    let hangReject!: (err: unknown) => void;
    const hang = new Promise<never>((_, reject) => {
      hangReject = reject;
    });
    vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

    const match = makeMatch();
    const sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    await vi.advanceTimersByTimeAsync(301_000);
    await sagaPromise;

    // Both players should be back in the queue
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });
});

// ── ST.1–ST.3: vrfTimeoutMs is config-driven (NOT sagaTimeoutMs) ────

describe('createDuelSaga — config-driven VRF timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── ST.1: Custom vrfTimeoutMs overrides default 300s ──────────────
  it('ST.1 — custom vrfTimeoutMs: 2000 → saga times out at 2s', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({
      matchmaking: queue,
      config: { vrfTimeoutMs: 2_000 } as unknown as HandlerDeps['config'],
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

  // ── ST.2: vrfTimeoutMs undefined → falls back to 300s default ────
  it('ST.2 — vrfTimeoutMs undefined (no config) → saga does NOT time out before 300s', async () => {
    const queue = new MatchmakingQueue();
    // Config without vrfTimeoutMs — the saga reads `deps.config?.vrfTimeoutMs ?? 300_000`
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

    // Advance 120s — should NOT have timed out yet (default is 300s)
    await vi.advanceTimersByTimeAsync(120_000);

    // Players should STILL be inDuel (saga has not timed out)
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    // Now advance past the 300s default
    await vi.advanceTimersByTimeAsync(181_000);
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
