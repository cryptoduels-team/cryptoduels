/**
 * S2: compensate() when createDuel tx SUCCEEDED → cancelDuel invoked.
 *
 * Bug: compensate() (create-duel-compensate.ts ~161-310) never calls
 * on-chain cancelDuel after a successful createDuel receipt. When the saga
 * fails AFTER the tx succeeded (e.g. timeout, onReceiptSuccess crash),
 * the duel is ACTIVE on-chain but the worker clears Redis state and
 * requeues players — orphaning the on-chain duel.
 *
 * RED: compensate() currently has NO cancelDuel call at all. These tests
 * assert the required behavior: when a txHash+receipt exist (tx succeeded),
 * compensate MUST call operator cancelDuel with the duelId, notify players
 * duel:cancelled, clear Redis, and requeue.
 *
 * Saigon fixture shapes:
 *   duelId:  42n (bigint)
 *   txHash:  0xabcdef... (lowercase hex)
 *   players: 0x1111... / 0x2222... (lowercase addresses)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';
import { compensate } from './create-duel-compensate.js';

// ── Saigon fixtures ───────────────────────────────────────────────────

const DUEL_ID = 42n;
const TX_HASH = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build deps with a mock cancelDuel on duelCreator.
 * This is the method compensate() SHOULD call when the tx succeeded.
 */
function makeDepsWithCancelDuel() {
  const queue = new MatchmakingQueue();
  const cancelDuelSpy = vi.fn().mockResolvedValue(TX_HASH);

  const deps = makeDeps({
    matchmaking: queue,
  } as unknown as Partial<HandlerDeps>);

  // Add cancelDuel and txHash to the duelCreator mock — compensate() reads
  // txHash to decide whether to call cancelDuel (on-chain tx succeeded path).
  (
    deps.duelCreator as unknown as {
      cancelDuel: ReturnType<typeof vi.fn>;
      txHash: `0x${string}`;
    }
  ).cancelDuel = cancelDuelSpy;
  (
    deps.duelCreator as unknown as { txHash: `0x${string}` }
  ).txHash = TX_HASH;

  return { deps, queue, cancelDuelSpy };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('S2 — compensate() when createDuel tx SUCCEEDED → cancelDuel invoked', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('S2.1 — compensate() with txHash (tx succeeded) calls cancelDuel on-chain with duelId', async () => {
    const { deps, cancelDuelSpy } = makeDepsWithCancelDuel();

    // Simulate: createDuel succeeded (txHash exists on duelCreator)
    // The compensate function receives the match, not the txHash directly.
    // The bug is that compensate() never reads duelCreator.txHash to call cancelDuel.
    //
    // DESIRED: compensate should call cancelDuel(DUEL_ID) when tx succeeded.
    // CURRENT: compensate() has no cancelDuel call at all → this test FAILS.

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout'));

    // CRITICAL: cancelDuel must be called when tx succeeded
    expect(cancelDuelSpy).toHaveBeenCalledTimes(1);
    expect(cancelDuelSpy).toHaveBeenCalledWith(DUEL_ID);
  });

  it('S2.2 — compensate() with txHash notifies both players duel:cancelled with correct shape', async () => {
    const { deps } = makeDepsWithCancelDuel();

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout'));

    // Find the duel:cancelled notification
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );

    expect(cancelledCall).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: guarded by toBeDefined() above
    expect(cancelledCall![0]).toEqual([PLAYER_1, PLAYER_2]);
    // biome-ignore lint/style/noNonNullAssertion: guarded by toBeDefined() above
    expect(cancelledCall![1]).toMatchObject({
      type: 'duel:cancelled',
      payload: expect.objectContaining({
        reason: expect.stringContaining('re-queued'),
      }),
    });
  });

  it('S2.3 — compensate() with txHash clears Redis state for both players', async () => {
    const { deps, queue } = makeDepsWithCancelDuel();

    // Put both players in duel state
    await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
    const matched = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(matched).not.toBeNull(); // both now inDuel

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout'));

    // After compensation, neither player should be inDuel
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);
  });

  it('S2.4 — compensate() with txHash requeues both players', async () => {
    const { deps, queue } = makeDepsWithCancelDuel();

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout'));

    // Both players should be back in the queue
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);
  });

  it('S2.5 — compensate() with txHash returns escalated=false when all steps succeed', async () => {
    const { deps } = makeDepsWithCancelDuel();

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);
    const result = await compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout'));

    // All steps succeeded → no escalation
    expect(result.p1Cleared).toBe(true);
    expect(result.p2Cleared).toBe(true);
    expect(result.escalated).toBe(false);
  });

  it('S2.6 — compensate() with txHash: cancelDuel failure does NOT abort player compensation', async () => {
    const queue = new MatchmakingQueue();
    const cancelDuelSpy = vi.fn().mockRejectedValue(new Error('RPC timeout'));

    const deps = makeDeps({
      matchmaking: queue,
    } as unknown as Partial<HandlerDeps>);
    (
      deps.duelCreator as unknown as { cancelDuel: ReturnType<typeof vi.fn> }
    ).cancelDuel = cancelDuelSpy;

    const match = makeMatch(PLAYER_1, PLAYER_2, TIER_1, COIN_FLIP, DUEL_ID);

    // Should NOT throw even if cancelDuel fails
    await expect(
      compensate(match, COIN_FLIP, TIER_1, deps, new Error('saga timeout')),
    ).resolves.toBeDefined();

    // Players should still be cleared and requeued despite cancelDuel failure
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);

    // duel:cancelled still sent
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();
  });
});
