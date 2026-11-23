/**
 * T2 — constitution #8 bot consent (odd/tasks/bot-fallback-liveness.md S2).
 *
 * Property #8: a human is NEVER matched against a bot without explicitly
 * accepting the offer. The offer→decision→match separation:
 *   1. worker OFFERS  → `queue:bot_offered` (gameType, tier, expiresInMs)
 *   2. client DECIDES → `queue:bot_accepted` | `queue:leave`
 *   3. only then      → executeBotMatch pairs the waiting human
 *
 * The offer rides the queue-timeout path (T1): when the max-wait fires the
 * player receives `queue:timeout` + the bot offer; the bot joins only on
 * acceptance. Silence (no decision within the window) = declined.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';
import { resetProcessedEventKeys } from '../ws/saga/create-duel-saga.js';
import { cancelAllBotTimers, executeBotMatch, resetBotRecoveryState } from './bot.js';
import { BOT_OFFER_TTL_MS, type BotOfferRecord, consumeBotOffer, offerBot } from './bot-offer.js';
import { commitCount } from './bot-test-helpers.js';

describe('T2 — constitution #8: bot offer/accept flow (in-memory offer state)', () => {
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

  it('L2.1 — offerBot records an offer with a TTL and returns the WS message payload', () => {
    const now = Date.now();
    vi.setSystemTime(now);

    const message = offerBot(PLAYER_1, TIER_1, COIN_FLIP);
    expect(message.type).toBe('queue:bot_offered');
    expect(message.payload).toEqual({
      tier: TIER_1,
      gameType: COIN_FLIP,
      expiresInMs: BOT_OFFER_TTL_MS,
    });
  });

  it('L2.1b — an instant-bucket offer (gameType=undefined) resolves a CONCRETE game (R2 BLOCKER-1)', () => {
    // The offer is the only point where the instant bucket's undefined game
    // can be resolved BEFORE the bot's on-chain entry (B1 commits to exactly
    // one (game, tier)); resolving later made every instant accept a phantom.
    const message = offerBot(PLAYER_1, TIER_1, undefined);
    expect(message.type).toBe('queue:bot_offered');
    expect(message.payload.gameType).toBeDefined();
    expect(typeof message.payload.gameType).toBe('number');
    // The stored offer carries the SAME concrete game the accept path will
    // re-queue and escrow for (pairing invariant entry.game === match.game).
    expect(consumeBotOffer(PLAYER_1)?.gameType).toBe(message.payload.gameType);
  });

  it('L2.2 — consumeBotOffer only accepts a live offer, exactly once (single-use)', () => {
    const now = Date.now();
    vi.setSystemTime(now);
    offerBot(PLAYER_1, TIER_1, COIN_FLIP);

    expect(consumeBotOffer(PLAYER_1)).toEqual({
      tier: TIER_1,
      gameType: COIN_FLIP,
    } satisfies BotOfferRecord);
    // Single-use: the second consume finds nothing.
    expect(consumeBotOffer(PLAYER_1)).toBeNull();
  });

  it('L2.3 — an expired offer is declined (silence = declined)', () => {
    const now = Date.now();
    vi.setSystemTime(now);
    offerBot(PLAYER_1, TIER_1, COIN_FLIP);

    vi.setSystemTime(now + BOT_OFFER_TTL_MS + 1);
    expect(consumeBotOffer(PLAYER_1)).toBeNull();
  });

  it('L2.4 — a fresh offer replaces a stale one (re-offer after reconnect)', () => {
    const now = Date.now();
    vi.setSystemTime(now);
    offerBot(PLAYER_1, TIER_1, COIN_FLIP);

    vi.setSystemTime(now + BOT_OFFER_TTL_MS + 1);
    offerBot(PLAYER_1, TIER_1, 2); // different game, fresh window
    expect(consumeBotOffer(PLAYER_1)).toEqual({ tier: TIER_1, gameType: 2 });
  });

  it('L2.5 — bot NEVER pairs without acceptance: timeout path sends offer, executeBotMatch runs only on accept', async () => {
    const deps = makeBotDeps();
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);

    // The timeout handler's offer step (what join-queue.ts now does):
    const offer = offerBot(PLAYER_1, TIER_1, COIN_FLIP);
    expect(offer.type).toBe('queue:bot_offered');

    // No decision yet → the worker does NOT inject the bot.
    await vi.advanceTimersByTimeAsync(BOT_OFFER_TTL_MS - 1);
    expect(commitCount(deps)).toBe(0);

    // Silence expires → declined; the human is out of the queue (removed by
    // the timeout handler) and the bot never pairs them.
    vi.setSystemTime(Date.now() + BOT_OFFER_TTL_MS + 1);
    expect(consumeBotOffer(PLAYER_1)).toBeNull();
    expect(commitCount(deps)).toBe(0);
  });

  it('L2.6 — acceptance injects the bot for the offered (tier, game)', async () => {
    const deps = makeBotDeps();
    await deps.matchmaking.addPlayer(PLAYER_1, TIER_1, COIN_FLIP);

    offerBot(PLAYER_1, TIER_1, COIN_FLIP);
    const decision = consumeBotOffer(PLAYER_1);
    expect(decision).not.toBeNull();

    // The accept handler runs the bot with the OFFERED (tier, game).
    await executeBotMatch(decision!.tier, decision!.gameType, deps);
    expect(commitCount(deps)).toBe(2);
    const addrs = vi.mocked(deps.sessions.notifyPlayer).mock.calls.map((c) => c[0]);
    expect(addrs).toContain(PLAYER_1);
    expect(addrs).toContain(BOT);
  });
});
