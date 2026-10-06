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
import {
  BOT,
  BOT_DELAY,
  CHESS,
  COIN_FLIP,
  PLAYER_1,
  TIER_1,
} from '../__tests__/factories/constants.js';

import { logger } from '../logger.js';
import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';

vi.mock('../logger.js', () => ({
  WideEvent: class WideEvent {
    private fields: Record<string, unknown> = {};
    constructor(private readonly action: string) {}
    add(key: string, value: unknown) {
      this.fields[key] = value;
      return this;
    }
    emit(_level: string) {
      /* no-op mock */
    }
    debug() {
      this.emit('debug');
    }
    info() {
      this.emit('info');
    }
    warn() {
      this.emit('warn');
    }
    error() {
      this.emit('error');
    }
  },
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('bot queue state desync recovery', () => {
  let deps: BotDeps;

  beforeEach(() => {
    vi.useFakeTimers();
    deps = makeBotDeps();
    resetBotRetryCounters();
    resetBotRecoveryState();
    cancelAllBotTimers();
  });

  afterEach(() => {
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
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

    expect(tryMatchSpy).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      'bot:queue_state_desync',
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    expect(removePlayerSpy).toHaveBeenCalledWith(BOT);
  });

  it('BD.4 — bot in queue with matching info AND tryMatch returns a pair: bot:match_found is logged', async () => {
    // Regression: the new `botInThisQueue` gate must not block the happy path.
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, COIN_FLIP);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

    expect(vi.mocked(logger.info)).toHaveBeenCalledWith(
      'bot:match_found',
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    expect(vi.mocked(deps.duelCreator.createDuel)).toHaveBeenCalledOnce();
  });

  it('BD.5 — desync recovery is capped: after MAX attempts logs exhausted and stops', async () => {
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, COIN_FLIP);

    // Persistent desync: tryMatch keeps returning null AND removePlayer is
    // simulated as failing (returns false → PLAYER_KEY survives) so isInQueue
    // keeps returning true on each reschedule.
    vi.spyOn(deps.matchmaking, 'tryMatch').mockResolvedValue(null);
    vi.spyOn(deps.matchmaking, 'removePlayer').mockResolvedValue(false);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    // Run enough virtual time for several desync recovery cycles (5s each).
    await vi.advanceTimersByTimeAsync((BOT_DELAY + 100) * 5);

    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'bot:queue_state_desync_exhausted',
      expect.objectContaining({ tierId: TIER_1, gameType: COIN_FLIP }),
    );
    // After exhaustion, the loop stops — no further `bot:queue_state_desync`
    // warns fire on subsequent ticks.
    vi.mocked(logger.warn).mockClear();
    await vi.advanceTimersByTimeAsync((BOT_DELAY + 100) * 3);
    expect(vi.mocked(logger.warn)).not.toHaveBeenCalledWith(
      'bot:queue_state_desync',
      expect.anything(),
    );
  });

  it('BD.2 — bot is in queue for a different (tier, gameType): logs stale + removes bot + falls through', async () => {
    // Player joins (tier 1, COIN_FLIP). Bot is queued for a DIFFERENT queue
    // (same tier, different gameType) — simulating a stale PLAYER_KEY pointing
    // to a queue the bot is no longer participating in.
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);
    await deps.matchmaking.addPlayer(BOT, TIER_1, CHESS);

    const removePlayerSpy = vi.spyOn(deps.matchmaking, 'removePlayer');

    scheduleBotMatch(TIER_1, COIN_FLIP, deps);
    await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      'bot:stale_player_key_different_queue',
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
    expect(vi.mocked(logger.info)).not.toHaveBeenCalledWith(
      'bot:already_in_queue_trying_match',
      expect.anything(),
    );
  });
});
