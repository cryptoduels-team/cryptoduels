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

import { beforeEach, describe, expect, it, type vi } from 'vitest';
import { COIN_FLIP, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { SagaDeps } from './create-duel-saga.js';
import { createDuelSaga, resetProcessedEventKeys } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

/**
 * A saga run is observable by the two commit notifications it sends — one per
 * player. notifyPending uses notifyPlayers, so this counts only commit_required.
 */
function commitCount(deps: SagaDeps): number {
  const mock = deps.sessions.notifyPlayer as unknown as ReturnType<typeof vi.fn>;
  return mock.mock.calls.filter((c) => (c[1] as { type: string }).type === 'match:commit_required')
    .length;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('IdempotencyKey in createDuelSaga', () => {
  beforeEach(() => {
    resetProcessedEventKeys();
  });

  it('IK.1 — same eventKey twice → saga processes only once', async () => {
    const deps = makeDeps();
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // commit_required sent to both players once — the replay was deduped
    expect(commitCount(deps)).toBe(2);
  });

  it('IK.2 — different eventKeys → saga processes both', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

    expect(commitCount(deps)).toBe(4);
  });

  it('IK.3 — eventKey derived from txHash:logIndex format', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    // Standard txHash:logIndex format
    const txHash = '0xaaa';
    const logIndex = 42;
    const eventKey = `${txHash}:${logIndex}`;

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(commitCount(deps)).toBe(2);

    // Duplicate with same txHash:logIndex should be deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(commitCount(deps)).toBe(2);
  });

  it('IK.4 — eventKey with different logIndex → different saga', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    const txHash = '0xaaa';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: `${txHash}:0` });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: `${txHash}:1` });

    // Different logIndex = different eventKey = both process
    expect(commitCount(deps)).toBe(4);
  });

  it('IK.5 — saga without eventKey always executes (backward compat)', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    // No eventKey → no dedup → both execute
    expect(commitCount(deps)).toBe(4);
  });

  it('IK.6 — eventKey removed on compensation failure to allow retry', async () => {
    const queue = new MatchmakingQueue();
    // The only failure source left is the pre-flight check: returning true raises
    // PlayerAlreadyInDuelError, the saga compensates, and the eventKey is removed.
    let inDuel = true;
    const deps = makeDeps({ matchmaking: queue, onChainDuelCheck: async () => inDuel });

    const match = makeMatch();
    const eventKey = '0xfail:0';

    // First call fails → compensates → eventKey removed (allows retry)
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(commitCount(deps)).toBe(0);

    // Second call with same key → proceeds because eventKey was removed on compensation
    inDuel = false;
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // 2 runs — eventKey was removed during compensation, allowing retry
    expect(commitCount(deps)).toBe(2);
  });

  it('IK.7 — eventKey is case-sensitive', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xABC:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xabc:0' });

    // Different case = different string = both process
    expect(commitCount(deps)).toBe(4);
  });

  it('IK.8 — empty eventKey string → no dedup (same as undefined)', async () => {
    const deps = makeDeps();
    const match = makeMatch();

    // Empty string is falsy, so the saga should skip the dedup check
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '' });

    // Empty string → no dedup → both execute
    expect(commitCount(deps)).toBe(4);
  });
});
