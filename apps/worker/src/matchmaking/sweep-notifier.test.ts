/**
 * Sweep → bot-offer liveness seam (PR #1814): the pre-match sweep evicts a
 * tier-1 player (30s) BEFORE the 60s max-wait timer fires, so the sweep must
 * OFFER the bot itself (constitution #8) — makeSweepBotOffer builds the
 * gated offer and the queue forwards it through the sweep path. A regression
 * that drops the offer must fail here (JD-F5-1814: this seam had zero unit
 * coverage and CI went green).
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLocalState, setBotDisabled } from './bot-recovery-shared-state.js';
import { expireStaleQueueEntries } from './queue-timeout.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { makeSweepBotOffer, wireSweepNotifier } from './sweep-notifier.js';

const PLAYER = `0x${'aa'.repeat(20)}`;
const BOT_DISABLED_ADDR = `0x${'b0'.repeat(20)}`;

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

describe('sweep-notifier — constitution #8 sweep bot offer seam', () => {
  beforeEach(() => {
    resetLocalState();
  });

  afterEach(() => {
    resetLocalState();
    vi.clearAllMocks();
  });

  it('sn.1 — makeSweepBotOffer returns a gated offer when the bot is enabled and ready', () => {
    const sessions = makeSessions();
    const offer = makeSweepBotOffer(true, sessions);
    expect(offer).toBeDefined();

    offer!(PLAYER, 1, 0);

    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(1);
    const [addr, message] = sessions.notifyPlayer.mock.calls[0] as [
      string,
      { type: string; payload: { tier: number; gameType: number } },
    ];
    expect(addr).toBe(PLAYER);
    expect(message.type).toBe('queue:bot_offered');
    expect(message.payload.tier).toBe(1);
    expect(typeof message.payload.gameType).toBe('number');
  });

  it('sn.2 — makeSweepBotOffer returns undefined when the bot is disabled', () => {
    expect(makeSweepBotOffer(false, makeSessions())).toBeUndefined();
  });

  it('sn.3 — a bot disabled by recovery is never offered (self-heal gate)', async () => {
    const sessions = makeSessions();
    await setBotDisabled(BOT_DISABLED_ADDR);

    const offer = makeSweepBotOffer(true, sessions);
    expect(offer).toBeDefined();

    offer!(PLAYER, 1, 0);

    expect(sessions.notifyPlayer).not.toHaveBeenCalled();
  });

  it('sn.4 — expireStaleQueueEntries forwards the bot offer for each evicted address', async () => {
    const notifyPlayer = vi.fn();
    const botOffer = vi.fn();

    await expireStaleQueueEntries(makeStaleRedis(PLAYER), 0, 1, notifyPlayer, botOffer);

    expect(notifyPlayer).toHaveBeenCalledWith(PLAYER, {
      type: 'queue:timeout',
      payload: { tier: 1, gameType: 0 },
    });
    expect(botOffer).toHaveBeenCalledTimes(1);
    expect(botOffer).toHaveBeenCalledWith(PLAYER, 1, 0);
  });

  it('sn.5 — late wiring: a wired sweep notifier + bot offer reach a sweep-evicted player', async () => {
    const sessions = makeSessions();
    const queue = new RedisMatchmakingQueue(makeStaleRedis(PLAYER) as never);
    wireSweepNotifier(queue, sessions, makeSweepBotOffer(true, sessions));

    await queue.tryMatch(1, 0);

    const calls = (
      sessions.notifyPlayer.mock.calls as [string, { type: string; payload?: { tier?: number } }][]
    ).filter(([addr]) => addr === PLAYER);
    expect(calls.some(([, m]) => m.type === 'queue:timeout' && m.payload?.tier === 1)).toBe(true);
    expect(calls.some(([, m]) => m.type === 'queue:bot_offered')).toBe(true);
  });
});
