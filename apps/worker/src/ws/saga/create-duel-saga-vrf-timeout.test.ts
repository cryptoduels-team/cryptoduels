/**
 * Create Duel Saga — VRF dedicated timeout (not the shared saga timeout).
 *
 * The saga's submitCreateDuel step uses `withAbortTimeout()` to enforce a
 * time limit on the createDuel on-chain call. Currently it reads
 * `deps.config?.sagaTimeoutMs ?? 120_000` (the general saga timeout).
 *
 * The config has a dedicated `vrfTimeoutMs` field (default: 300_000 = 5 min)
 * that is meant for VRF-specific operations. The VRF step should use this
 * dedicated timeout instead of the general saga timeout.
 *
 * This test verifies:
 *   1. The VRF step reads vrfTimeoutMs from config
 *   2. The general sagaTimeoutMs is NOT used for the VRF step
 *   3. vrfTimeoutMs defaults to 300_000 when not provided
 *
 * RED: The VRF step currently uses sagaTimeoutMs (120s), not vrfTimeoutMs.
 * This test asserts the VRF-specific timeout behavior and fails today.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ---------------------------------------------------------------------------
// ST.4: VRF-specific timeout (vrfTimeoutMs)
// ---------------------------------------------------------------------------

describe('createDuelSaga — VRF dedicated timeout', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('VRF.1 — createDuel hangs: saga uses vrfTimeoutMs (300s), NOT sagaTimeoutMs (120s)', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({
      matchmaking: queue,
      config: {
        // General saga timeout is 120s (default)
        sagaTimeoutMs: 120_000,
        // But VRF timeout should be 300s (5 min)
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

    // Advance 2 min — past sagaTimeoutMs (120s) but BEFORE vrfTimeoutMs (300s)
    await vi.advanceTimersByTimeAsync(121_000);

    // At this point, the saga should NOT have compensated yet
    // because it should be using vrfTimeoutMs (300s), not sagaTimeoutMs (120s)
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
      config: {
        sagaTimeoutMs: 60_000, // small value to confirm saga timeout is NOT used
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
    const _sagaPromise = createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // Advance 120s — past the small sagaTimeoutMs (60s) AND past a hypothetical
    // 60s timeout, but NOT past the VRF default (300_000)
    await vi.advanceTimersByTimeAsync(120_000);

    // Players should STILL be inDuel — the VRF step uses 300_000 default,
    // not the sagaTimeoutMs (60_000)
    expect(await queue.isInDuel(PLAYER_1)).toBe(true);
    expect(await queue.isInDuel(PLAYER_2)).toBe(true);

    hangReject(new Error('teardown'));
    await Promise.resolve();
  });
});
