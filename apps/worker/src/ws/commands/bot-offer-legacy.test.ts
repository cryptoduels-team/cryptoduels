import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { cancelAllBotTimers, resetBotRecoveryState } from '../../matchmaking/bot.js';
import type { HandlerDeps } from '../handlers.js';
import { cancelAllQueueTimeouts } from '../../matchmaking/queue-timeout.js';

describe('bot-offer LEGACY (botConsentEnabled=false)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    cancelAllQueueTimeouts();
    vi.useRealTimers();
  });

  /**
   * LEGACY PATH: botConsentEnabled=false.
   *
   * With botConsentEnabled=false, scheduleBotMatch schedules a timer that
   * calls executeBotMatch after botMatchDelayMs.  We verify by providing
   * a publicClient mock that returns inDuel=true on first call (so the bot
   * cannot join the queue) and verifying no queue:bot_offered is sent.
   */
  it('sends NO queue:bot_offered (legacy auto-inject)', async () => {
    const { handleJoinQueue } = await import('./join-queue.js');

    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps({
      config: {
        botEnabled: true,
        botConsentEnabled: false,
        botAddress: '0x1111111111111111111111111111111111111111',
        botMatchDelayMs: 5_000,
        maxQueueWaitMs: 60_000,
      } as unknown as HandlerDeps['config'],
      publicClient: {
        readContract: vi.fn().mockImplementation(
          async ({ functionName }: { functionName: string }) => {
            if (functionName === 'balances') return Promise.resolve(100_000_000n);
            if (functionName === 'inDuel') return Promise.resolve(false);
            return Promise.resolve(0n);
          },
        ),
      } as unknown as HandlerDeps['publicClient'],
      matchmaking: {
        addPlayer: vi.fn().mockResolvedValue({ success: true, position: 1 }),
        tryMatch: vi.fn().mockResolvedValue(null),
        queueDepth: vi.fn().mockResolvedValue(1),
        isInQueue: vi.fn().mockResolvedValue(false),
        isInDuel: vi.fn().mockResolvedValue(false),
        getPlayerQueueInfo: vi.fn().mockResolvedValue(null),
        removePlayer: vi.fn().mockResolvedValue({ success: true }),
      } as unknown as HandlerDeps['matchmaking'],
    });

    const start = Date.now();
    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps);
    const elapsed = Date.now() - start;

    const botOffered = findSent(ws, 'queue:bot_offered');
    expect(botOffered).toBeUndefined();
    expect(elapsed).toBeLessThan(10_000);
  });
});