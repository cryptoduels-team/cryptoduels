/**
 * S3: compensate() when tx did NOT succeed → cancelDuel NOT invoked.
 *
 * When createDuel throws BEFORE submitting the tx (gas estimation failure,
 * nonce error, RPC timeout before writeContract), there is no on-chain duel
 * to cancel. compensate() must NOT call cancelDuel, only clear Redis + requeue
 * + notify.
 *
 * RED: this test currently PASSES (compensate never calls cancelDuel at all).
 * After S2 is implemented (cancelDuel on success), S3 ensures the guard is
 * correct: no cancelDuel when there is no txHash.
 *
 * Saigon fixture shapes:
 *   players: 0x1111... / 0x2222... (lowercase addresses)
 *   tierId:  1
 *   gameType: COIN_FLIP (0)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';
import { compensate } from './create-duel-compensate.js';

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build deps where duelCreator.txHash is undefined (tx never submitted).
 * cancelDuel exists on the mock but should NOT be called.
 */
function makeDepsWithoutTxHash() {
  const queue = new MatchmakingQueue();
  const cancelDuelSpy = vi.fn().mockResolvedValue('0x0' as `0x${string}`);

  const deps = makeDeps({
    matchmaking: queue,
  } as unknown as Partial<HandlerDeps>);

  // DuelCreator mock has cancelDuel but txHash is undefined (tx never submitted)
  (
    deps.duelCreator as unknown as {
      cancelDuel: ReturnType<typeof vi.fn>;
      txHash: undefined;
    }
  ).cancelDuel = cancelDuelSpy;
  (
    deps.duelCreator as unknown as { txHash: undefined }
  ).txHash = undefined;

  return { deps, queue, cancelDuelSpy };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('S3 — compensate() when tx did NOT succeed → cancelDuel NOT invoked', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('S3.1 — compensate() without txHash does NOT call cancelDuel', async () => {
    const { deps, cancelDuelSpy } = makeDepsWithoutTxHash();

    const match = makeMatch();
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('gas estimation failed'));

    // CRITICAL: cancelDuel must NOT be called when there is no txHash
    expect(cancelDuelSpy).not.toHaveBeenCalled();
  });

  it('S3.2 — compensate() without txHash still clears Redis for both players', async () => {
    const { deps, queue } = makeDepsWithoutTxHash();

    // Put both players in duel state
    await queue.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await queue.addPlayer(PLAYER_2, TIER_1, COIN_FLIP);
    const matched = await queue.tryMatch(TIER_1, COIN_FLIP);
    expect(matched).not.toBeNull();

    const match = makeMatch();
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('gas estimation failed'));

    // Players cleared from inDuel
    expect(await queue.isInDuel(PLAYER_1)).toBe(false);
    expect(await queue.isInDuel(PLAYER_2)).toBe(false);
  });

  it('S3.3 — compensate() without txHash requeues both players', async () => {
    const { deps, queue } = makeDepsWithoutTxHash();

    const match = makeMatch();
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('gas estimation failed'));

    // Both players back in queue
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);
  });

  it('S3.4 — compensate() without txHash sends duel:cancelled to both players', async () => {
    const { deps } = makeDepsWithoutTxHash();

    const match = makeMatch();
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('gas estimation failed'));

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

  it('S3.5 — compensate() without txHash returns correct result shape', async () => {
    const { deps } = makeDepsWithoutTxHash();

    const match = makeMatch();
    const result = await compensate(match, COIN_FLIP, TIER_1, deps, new Error('nonce too low'));

    expect(result).toEqual({
      p1Cleared: true,
      p2Cleared: true,
      escalated: false,
    });
  });

  it('S3.6 — compensate() with empty string txHash also skips cancelDuel', async () => {
    // Edge case: txHash is empty string (not undefined) — still means no on-chain tx
    const queue = new MatchmakingQueue();
    const cancelDuelSpy = vi.fn().mockResolvedValue('0x0' as `0x${string}`);

    const deps = makeDeps({
      matchmaking: queue,
    } as unknown as Partial<HandlerDeps>);
    (
      deps.duelCreator as unknown as {
        cancelDuel: ReturnType<typeof vi.fn>;
        txHash: string;
      }
    ).cancelDuel = cancelDuelSpy;
    (
      deps.duelCreator as unknown as { txHash: string }
    ).txHash = '';

    const match = makeMatch();
    await compensate(match, COIN_FLIP, TIER_1, deps, new Error('pre-submit failure'));

    // Empty txHash = no on-chain tx → cancelDuel NOT called
    expect(cancelDuelSpy).not.toHaveBeenCalled();

    // But players still cleared and requeued
    expect(await queue.isInQueue(PLAYER_1)).toBe(true);
    expect(await queue.isInQueue(PLAYER_2)).toBe(true);
  });
});
