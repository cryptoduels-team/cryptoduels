/**
 * IdempotencyKey in createDuel — TDD for saga deduplication.
 *
 * Desired behavior:
 * - createDuelSaga called with eventKey (txHash:logIndex or duelId:timestamp)
 * - Same eventKey → saga skips (idempotent)
 * - Different eventKeys → saga processes
 * - eventKey derived from txHash:logIndex format
 *
 * The saga already has basic eventKey support (processedEventKeys Set).
 * These tests verify the desired behavior more rigorously.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { createDuelSaga, resetDuelCircuitBreaker, resetProcessedEventKeys } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Tests ──────────────────────────────────────────────────────────────

describe('IdempotencyKey in createDuelSaga', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  it('IK.1 — same eventKey twice → saga processes only once', async () => {
    const deps = makeDeps();
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // createDuel called only once — second call was deduped
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
    expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
      PLAYER_1, PLAYER_2, COIN_FLIP, TIER_1,
    );
  });

  it('IK.2 — different eventKeys → saga processes both', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IK.3 — eventKey derived from txHash:logIndex format', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    // Standard txHash:logIndex format
    const txHash = '0xaaa';
    const logIndex = 42;
    const eventKey = `${txHash}:${logIndex}`;

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // Duplicate with same txHash:logIndex should be deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('IK.4 — eventKey with different logIndex → different saga', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    const txHash = '0xaaa';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: `${txHash}:0` });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: `${txHash}:1` });

    // Different logIndex = different eventKey = both process
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IK.5 — saga without eventKey always executes (backward compat)', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // No eventKey → no dedup → both execute
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IK.6 — eventKey removed on compensation failure to allow retry', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(new Error('tx reverted'));

    const match = makeMatch();
    const eventKey = '0xfail:0';

    // First call fails → compensates → eventKey removed (allows retry)
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // Second call with same key → proceeds because eventKey was removed on compensation
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // 2 calls — eventKey was removed during compensation, allowing retry
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IK.7 — eventKey is case-sensitive', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xABC:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xabc:0' });

    // Different case = different string = both process
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IK.8 — empty eventKey string → no dedup (same as undefined)', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    // Empty string is falsy, so the saga should skip the dedup check
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '' });

    // Empty string → no dedup → both execute
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });
});
