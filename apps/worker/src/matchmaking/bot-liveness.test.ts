/**
 * Liveness pins (bot-dev-autoplay S2, supersedes odd/tasks/bot-fallback-liveness
 * T1/S3): the bot is a REGULAR queue player — scheduleBotMatch auto-injects
 * after BOT_MATCH_DELAY_MS (5s), and the failed-match paths do NOT retry in a
 * tight loop (the desync branch is bounded by MAX_DESYNC_RECOVERIES; the
 * recovery/in-duel paths return and re-enter via the next scheduler fire).
 *
 * Historical note (S1 defect, accepted trade-off): with auto-inject the bot
 * fires 5s after a human joins and can pair a human before two humans widen
 * into range. Director-accepted for the dev phase — bot-network-gate makes it
 * impossible on mainnet (resolveBotEnabled, Saigon-only allowlist).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';
import { resetProcessedEventKeys } from '../ws/saga/create-duel-saga.js';
import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  scheduleBotMatch,
} from './bot.js';
import { commitCount } from './bot-test-helpers.js';

const BOT_DELAY_MS = 5_000;

describe('bot liveness — auto-inject schedule + bounded re-entry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetProcessedEventKeys();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('L1.1 — scheduleBotMatch auto-injects: the timer pairs the waiting human after the delay', async () => {
    const deps = makeBotDeps();

    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    scheduleBotMatch(TIER_1, COIN_FLIP, deps);

    await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 1_000);
    expect(commitCount(deps)).toBe(2);
    expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
  });

  it('L1.2 — direct executeBotMatch on the liveness path pairs the human too', async () => {
    const deps = makeBotDeps();

    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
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

    // Recovery self-heal fires at most once (RECOVERY_TIMEOUT_MS 30s window);
    // a retry LOOP (the old ~2s loop) would pair or re-queue repeatedly here.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(commitCount(deps)).toBeLessThanOrEqual(2);
  });
});
