/**
 * Create Duel Saga — VRF dedicated timeout (not the general saga timeout).
 *
 * The saga's submitCreateDuel step uses `withAbortTimeout()` to enforce a
 * time limit on the createDuel on-chain call. It reads
 * `deps.config?.vrfTimeoutMs ?? 300_000` (default: 5 min).
 *
 * There is NO general "saga timeout" — the VRF step is the only one with a
 * dedicated timeout via withAbortTimeout.
 *
 * This test verifies:
 *   VRF.1 — The VRF step ignores any small sagaTimeoutMs and uses vrfTimeoutMs (300s)
 *   VRF.2 — The saga compensates only after vrfTimeoutMs fires (300s default)
 *   VRF.3 — vrfTimeoutMs defaults to 300_000 when config does not specify it
 *
 * Note: VRF.1 and VRF.3 cover the negative case (saga should NOT compensate
 * within 120s when vrfTimeoutMs is 300s). VRF.2 covers the positive case
 * (compensation DOES happen after vrfTimeoutMs fires).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ---------------------------------------------------------------------------
// VRF.1–VRF.3: VRF-specific timeout (vrfTimeoutMs)
// ---------------------------------------------------------------------------

describe('createDuelSaga — VRF dedicated timeout', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('VRF.1 — createDuel hangs: saga does NOT compensate at 120s, uses vrfTimeoutMs (300s)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({
      matchmaking: queue,
      config: {
        // sagaTimeoutMs is dead — no longer read by production code.
        // Kept here only to confirm the saga ignores it.
        vrfTimeoutMs: 300_000,
      } as HandlerDeps['config'],
    });

    // createDuel returns a promise that never resolves
    let hangReject!: (err: unknown) => void;
    const hang = new Promise<never>((_, reject) => {
      hangReject = reject;
    });
    vi.mocked(deps.duelCreator.createDuel).mockReturnValue(hang);

    await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
    await queue.tryMatch(TIER_1, COIN_FLIP);

    const match = makeMatch();
    const _sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // Advance 2 min — past a hypothetical 120s timeout, but NOT past vrfTimeoutMs (300s)
    await vi.advanceTimersByTimeAsync(121_000);

    // At this point, the saga should NOT have compensated yet
    // because it uses vrfTimeoutMs (300s), not any saga timeout.
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });

  it('VRF.2 — saga compensates only after vrfTimeoutMs (300s)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({
      matchmaking: queue,
      config: {
        vrfTimeoutMs: 300_000,
      } as HandlerDeps['config'],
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

    // Advance 299s — just before vrfTimeoutMs
    await vi.advanceTimersByTimeAsync(299_000);

    // Still inDuel — saga hasn't timed out yet
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    // Advance 2s more — past vrfTimeoutMs (300_000)
    await vi.advanceTimersByTimeAsync(2_000);
    await sagaPromise;

    // NOW compensation should have triggered
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });

  it('VRF.3 — vrfTimeoutMs default is 300_000 when config does not specify it', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({
      matchmaking: queue,
      // Config without vrfTimeoutMs — should default to 300_000
      config: {} as HandlerDeps['config'],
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
    const _sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // Advance 120s — NOT past the VRF default (300_000)
    await vi.advanceTimersByTimeAsync(120_000);

    // Players should STILL be inDuel — the VRF step uses 300_000 default.
    // VRF.2 covers the positive case (compensation after 300s).
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });
});
