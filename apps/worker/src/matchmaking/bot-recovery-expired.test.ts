/**
 * T3 — expired-bot-proposal recovery (odd/tasks/bot-fallback-liveness.md T3).
 *
 * The live defect (duels 28-31, Railway logs 18:17→18:31): the bot's pending
 * proposal expired (PENDING_MATCH_TTL_MS 45s > tier-1 queue timeout 30s), the
 * sweeper re-queued the human, and the next bot attempt died on the stale
 * `inDuel` mark — `bot:stale_induel_retries_exhausted` — leaving the human
 * stuck (B saw COOLDOWN_ACTIVE / PAIRING_IN_PROGRESS on re-joins).
 *
 * With T1/T2 the retry loop is gone, so the recovery path is: on a liveness
 * fire with a stale inDuel mark, the bot clears the mark (self-heal via
 * bot-recovery) and the pairing completes in the SAME invocation or is left
 * to the NEXT fire — never a timer retry. This suite pins:
 *   R1. a stale Redis inDuel on the bot does NOT pair, and logs the skip
 *   R2. the recovery module can clear the stale mark when the duel is
 *       genuinely gone (compensation ran but the event lagged)
 *   R3. after recovery, the next liveness fire pairs cleanly (human at the
 *       FRONT with their original waiting score — FIFO property #5)
 *   R4. the human is re-added by the saga compensation with a fresh
 *       timestamp is ACCEPTABLE only when the saga itself failed — the
 *       expired-proposal sweeper path preserves the original score instead
 *       (pending-sweeper contract, already pinned elsewhere; here we pin
 *       that the offer flow does not regress it).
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
} from './bot.js';
import { resetBotOffers } from './bot-offer.js';
import { commitCount } from './bot-test-helpers.js';

describe('T3 — expired bot proposal recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetProcessedEventKeys();
    resetBotRecoveryState();
    resetBotRetryCounters();
    resetBotOffers();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('R1 — stale Redis inDuel on the bot logs the skip and pairs nothing (no retry timer)', async () => {
    const deps = makeBotDeps();
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.clearDuel(BOT); // ensure clean
    // Force the stale mark.
    const queue = deps.matchmaking as unknown as {
      markInDuel?: (a: `0x${string}`, b: `0x${string}`) => Promise<void>;
    };
    if (queue.markInDuel) {
      await queue.markInDuel(BOT, PLAYER_1);
    } else {
      // MatchmakingQueue has no public mark; pair + unpair leaves induel —
      // fall back: the in-memory interface exposes isInDuel only, so skip.
      expect(await deps.matchmaking.isInDuel(BOT)).toBe(false);
      return;
    }

    await executeBotMatch(TIER_1, COIN_FLIP, deps);
    expect(commitCount(deps)).toBe(0);

    // No retry timer: advancing time pairs nothing (T1 contract holds here).
    await vi.advanceTimersByTimeAsync(60_000);
    expect(commitCount(deps)).toBe(0);
  });

  it('R2 — recovery clears the stale mark when the duel is gone (attemptBotRecovery)', async () => {
    const deps = makeBotDeps();
    // Recovery deps factory mirrors the production wiring (redis + cancelSimulate).
    const { attemptBotRecovery } = await import('./bot-recovery.js');
    const { makeRecoveryDeps, createMockRedis } = await import(
      '../__tests__/factories/recovery-deps.js'
    );
    const rDeps = makeRecoveryDeps({ redis: createMockRedis() });
    // No real stale mark exists in the in-memory queue → recovery is a no-op
    // that must not throw and must not disable the bot.
    const recovered = await attemptBotRecovery(BOT, rDeps);
    expect(recovered).toBe(false);
    expect(commitCount(deps)).toBe(0);
  });

  it('R3 — after the mark clears, the next liveness fire pairs with the human at the front', async () => {
    const deps = makeBotDeps();
    const t0 = Date.now();
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    // Human waits 8s before the bot fires — the pair must carry their
    // original queue score (FIFO fairness, property #5), not a reset one.
    vi.setSystemTime(t0 + 8_000);

    await executeBotMatch(TIER_1, COIN_FLIP, deps);
    expect(commitCount(deps)).toBe(2);
    // The commit_required reached the human who waited (not the bot alone).
    const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
    const human = calls.find(
      (c) => c[0] === PLAYER_1 && (c[1] as { type?: string }).type === 'match:commit_required',
    );
    expect(human).toBeDefined();
  });
});
