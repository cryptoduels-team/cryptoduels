/**
 * Bot queue state desync — TDD RED-first.
 *
 * In production we observed the bot stuck in this exact pattern: a player joins
 * the queue, the bot schedules a match, and at the +5s tick logs
 * `bot:already_in_queue_trying_match` — but no `match:pending`/`saga:duel:start`
 * follows, the human times out at 60s, and the cycle repeats forever.
 *
 * Root cause: in the Redis backend, `isInQueue(bot)` checks `EXISTS PLAYER_KEY`
 * (a hash with TTL) while `tryMatch` does `ZPOPMIN x2` on the sorted set
 * (no TTL). The post-atomic pipeline that DELs `PLAYER_KEY` after the Lua
 * `atomicPair` runs as a separate non-atomic step — if it fails partially, the
 * sorted-set entry is gone but `PLAYER_KEY` persists. `isInQueue` then returns
 * true while the bot is no longer in the sorted set; `tryMatch` finds only one
 * player and returns null silently — no log, no recovery.
 *
 * Desired behaviour:
 *   - When `tryMatch` returns null while the bot's stored queue info matches
 *     the current `(tierId, gameType)` pairing → log warn `bot:queue_state_desync`,
 *     cleanup the stale state via `removePlayer(bot)`, and reschedule.
 *   - When the bot's stored queue info points to a DIFFERENT
 *     `(tierId, gameType)` → log warn `bot:stale_player_key_different_queue`,
 *     cleanup, and fall through to the "bot not in queue" path so the bot is
 *     added fresh to the correct queue.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, CHESS, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';
import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';
import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';

let capture: WideEventCapture;

describe('bot queue state desync recovery', () => {
  let deps: BotDeps;

  beforeEach(() => {
    capture = captureWideEvents();
    vi.useFakeTimers();
    deps = makeBotDeps();
    resetBotRetryCounters();
    resetBotRecoveryState();
    cancelAllBotTimers();
  });

  afterEach(() => {
    capture.stop();
    cancelAllBotTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('BD.1 — tryMatch returns null while queue info matches: logs desync + removes bot', async () => {
    // Player joins the queue. Bot also "in queue" (PLAYER_KEY exists).
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, COIN_FLIP);

    // Simulate the Redis desync: tryMatch returns null even though the bot's
    // PLAYER_KEY says it is in this (tier, gameType) queue.
    const tryMatchSpy = vi.spyOn(deps.matchmaking, 'tryMatch').mockResolvedValue(null);
    const removePlayerSpy = vi.spyOn(deps.matchmaking, 'removePlayer');

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

    expect(tryMatchSpy).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
    expect(capture.fields('warn', 'bot:queue_state_desync')).toContainEqual(
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    expect(removePlayerSpy).toHaveBeenCalledWith(BOT);
  });

  it('BD.4 — bot in queue with matching info AND tryMatch returns a pair: bot:match_found is logged and saga notifications fire', async () => {
    // Regression: the new `botInThisQueue` gate must not block the happy path.
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

    expect(capture.fields('info', 'bot:match_found')).toContainEqual(
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    // After ADR-0036: the saga sends notifications, not duelCreator.createDuel
    // 2x match:commit_required (one per player). bot-consent-settlement-fix S2:
    // the pending step is gone — commit_required is the only announcement.
    expect(vi.mocked(deps.sessions.notifyPlayers).mock.calls.length).toBe(0);
    expect(vi.mocked(deps.sessions.notifyPlayer).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('BD.5 — desync recovery is capped: after MAX attempts logs exhausted and stops', async () => {
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, COIN_FLIP);

    // Persistent desync: tryMatch keeps returning null AND removePlayer is
    // simulated as failing (returns false → PLAYER_KEY survives) so isInQueue
    // keeps returning true on each reschedule.
    vi.spyOn(deps.matchmaking, 'tryMatch').mockResolvedValue(null);
    vi.spyOn(deps.matchmaking, 'removePlayer').mockResolvedValue(false);

    // T1: no timer retries — drive the desync path with repeated liveness invocations.
    for (let i = 0; i < 5; i++) {
      await executeBotMatch(TIER_1, COIN_FLIP, deps);
    }

    expect(capture.fields('error', 'bot:queue_state_desync_exhausted')).toContainEqual(
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    // After exhaustion, the loop stops — no further `bot:queue_state_desync`
    // warns fire on subsequent ticks. Reset first: the buffer still holds the
    // warns from the recovery attempts above.
    capture.reset();
    // T1: no timer loop — each liveness fire attempts ONE desync cleanup. The cap
    // now bounds fires-to-exhaustion (3 fires → 3 warns → 1 exhausted error), and
    // the exhausted path returns without further same-fire work.
    for (let i = 0; i < 3; i++) {
      await executeBotMatch(TIER_1, COIN_FLIP, deps);
    }
    // Exactly one desync warn per fire (bounded), then exhaustion.
    expect(capture.fields('warn', 'bot:queue_state_desync')).toHaveLength(3);
    expect(capture.fields('error', 'bot:queue_state_desync_exhausted')).toHaveLength(1);
  });

  it('BD.2 — bot is in queue for a different (tier, gameType): logs stale + removes bot + falls through', async () => {
    // Player joins (tier 1, COIN_FLIP). Bot is queued for a DIFFERENT queue
    // (same tier, different gameType) — simulating a stale PLAYER_KEY pointing
    // to a queue the bot is no longer participating in.
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, CHESS);

    const removePlayerSpy = vi.spyOn(deps.matchmaking, 'removePlayer');

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

    expect(capture.fields('warn', 'bot:stale_player_key_different_queue')).toContainEqual(
      expect.objectContaining({
        tierId: TIER_1,
        gameType: COIN_FLIP,
        storedTier: TIER_1,
        storedGame: CHESS,
      }),
    );
    expect(removePlayerSpy).toHaveBeenCalledWith(BOT);
    // The bot must NOT enter the silent `bot:already_in_queue_trying_match`
    // dead-end when the stored queue is different — the recovery path must
    // run instead.
    expect(capture.fields('info', 'bot:already_in_queue_trying_match')).toHaveLength(0);
  });
});
