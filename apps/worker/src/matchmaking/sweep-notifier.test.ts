/**
 * Sweep notifier seam (PR #1814, liveness H2): the pre-match sweep evicts a
 * tier-1 player (30s) BEFORE the 60s max-wait timer fires — without the
 * notifier the eviction is silent (a dead searching UI with no exit).
 *
 * bot-dev-autoplay S2 (2026-12-05): the sweep delivers a PLAIN queue:timeout
 * — no bot offer (the consent flow is gone; the bot schedules itself on
 * join, 5s, and pairs like a regular player). A regression that drops the
 * queue:timeout must fail here.
 */

import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { expireStaleQueueEntries } from './queue-timeout.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { wireSweepNotifier } from './sweep-notifier.js';

const PLAYER = `0x${'aa'.repeat(20)}`;

const makeSessions = () => ({ notifyPlayer: vi.fn() });

/** Fake redis: exactly one stale entry in the tier bucket (exp.4 pattern). */
const makeStaleRedis = (stale: string) =>
  ({
    defineCommand: vi.fn().mockReturnThis(),
    zrangebyscore: vi.fn().mockResolvedValue([stale]),
    pipeline: vi.fn().mockReturnValue({
      zrem: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      incr: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([[null, 1]]),
    }),
    atomicPair: vi.fn().mockResolvedValue(null),
  }) as unknown as Redis;

describe('sweep-notifier — plain queue:timeout on sweep eviction', () => {
  it('sn.1 — expireStaleQueueEntries notifies each evicted address and offers nothing', async () => {
    const notifyPlayer = vi.fn();
    const unexpectedOffer = vi.fn(
      (_address: unknown, _tier: unknown, _gameType: unknown) => void 0,
    );
    void unexpectedOffer; // signature gone from the function — a visitor would crash

    await expireStaleQueueEntries(makeStaleRedis(PLAYER), 0, 1, notifyPlayer);

    expect(notifyPlayer).toHaveBeenCalledWith(PLAYER, {
      type: 'queue:timeout',
      payload: { tier: 1, gameType: 0 },
    });
  });

  it('sn.2 — late wiring: a wired sweep notifier reaches a sweep-evicted player (plain timeout)', async () => {
    const sessions = makeSessions();
    const queue = new RedisMatchmakingQueue(makeStaleRedis(PLAYER) as never);
    wireSweepNotifier(queue, sessions);

    await queue.tryMatch(1, 0);

    const calls = (
      sessions.notifyPlayer.mock.calls as [string, { type: string; payload?: { tier?: number } }][]
    ).filter(([addr]) => addr === PLAYER);
    expect(calls.some(([, m]) => m.type === 'queue:timeout' && m.payload?.tier === 1)).toBe(true);
    expect(calls.some(([, m]) => m.type === 'queue:bot_offered')).toBe(false);
  });
});
