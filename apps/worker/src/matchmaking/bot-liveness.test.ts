/**
 * T1 — bot gated to the LIVENESS path (odd/tasks/bot-fallback-liveness.md S1/S3).
 *
 * The old behavior (scheduleBotMatch firing after BOT_MATCH_DELAY_MS with a
 * ~2s retry loop) lets the bot intercept the dynamic rating window before two
 * humans can pair (live defect: duels 28-31 on Saigon — bot matched at widen
 * 16 while the humans needed widen 32). The bot is plan C: it may join only
 * when a waiting human's queue timeout FIRED (the liveness guarantee), never
 * inside the widening race.
 *
 * The production entry point is `executeBotMatch(tierId, gameType, deps)`
 * invoked from the queue-timeout handler; `scheduleBotMatch` becomes a no-op
 * (the compensation requeue path re-queues the HUMAN — the bot returns only
 * via the next timeout fire), so the widening race is never interrupted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';
import { resetProcessedEventKeys } from '../ws/saga/create-duel-saga.js';
import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { commitCount } from './bot-test-helpers.js';

const BOT_DELAY_MS = 5_000;

describe('T1 — bot fires only on the liveness path', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetProcessedEventKeys();
    resetBotRecoveryState();
    resetBotRetryCounters();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('L1.1 — scheduleBotMatch no longer auto-injects the bot (idle timer must be a no-op)', async () => {
    const deps = makeBotDeps();

    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    // The old call site (join-queue.ts) still schedules on join — this must
    // now be a no-op so the widening window race is never interrupted.
    scheduleBotMatch(TIER_1, COIN_FLIP, deps);

    await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 1_000);
    expect(commitCount(deps)).toBe(0);
    expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
  });

  it('L1.2 — the bot joins ONLY when the queue timeout fires (executeBotMatch on liveness)', async () => {
    const deps = makeBotDeps();

    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    // Liveness: the queue-timeout handler calls executeBotMatch AFTER removing
    // the human from the queue... no — the timeout path removes the human and
    // notifies; the bot match must be proposed INSTEAD of the plain timeout:
    // the handler runs executeBotMatch so the bot pairs the waiting human.
    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    expect(commitCount(deps)).toBe(2);
    const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
    const addrs = calls.map((c) => c[0]);
    expect(addrs).toContain(PLAYER_1);
    expect(addrs).toContain(BOT);
  });

  it('L1.3 — executeBotMatch does nothing when the queue is empty (no humans waiting)', async () => {
    const deps = makeBotDeps();

    await executeBotMatch(TIER_1, COIN_FLIP, deps);
    expect(commitCount(deps)).toBe(0);
  });

  it('L1.4 — no retry loop: a failed bot match does not re-schedule itself within seconds', async () => {
    const deps = makeBotDeps({
      onChainDuelCheck: async () => true, // bot "in duel" → old code retried
    });

    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await executeBotMatch(TIER_1, COIN_FLIP, deps);

    // The old implementation scheduled retries (~2s). The liveness gate means
    // the ONLY re-entry is the next queue:timeout — advancing time alone must
    // not pair anyone.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(commitCount(deps)).toBe(0);
  });
});
