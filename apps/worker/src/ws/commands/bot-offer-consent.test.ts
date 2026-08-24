import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from '../../matchmaking/bot.js';
import type { HandlerDeps } from '../handlers.js';
import { cancelAllQueueTimeouts } from '../../matchmaking/queue-timeout.js';

// Module-level mock — vi.mock is hoisted so this runs before any imports.
const hoisted = vi.hoisted(() => ({
  dispatchBotOfferMock: vi.fn(),
  offerBotMatchMock: vi.fn(),
}));

const { dispatchBotOfferMock, offerBotMatchMock } = hoisted;

vi.mock('../../matchmaking/bot-consent-wiring.js', () => ({
  dispatchBotOffer: dispatchBotOfferMock,
}));

describe('bot-offer CONSENT-GATED (botConsentEnabled=true)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetBotRetryCounters();
    dispatchBotOfferMock.mockReset();
    offerBotMatchMock.mockReset();
  });

  afterEach(() => {
    cancelAllBotTimers();
    cancelAllQueueTimeouts();
    vi.useRealTimers();
  });

  it('consent path: scheduleBotMatch dispatches bot offer at delay', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps({
      config: {
        botEnabled: true,
        botConsentEnabled: true,
        botAddress: '0x1111111111111111111111111111111111111111',
        botMatchDelayMs: 5_000,
        maxQueueWaitMs: 60_000,
      },
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
        getWs: vi.fn().mockReturnValue(ws),
      } as unknown as HandlerDeps['sessions'],
      matchmaking: {
        addPlayer: vi.fn().mockResolvedValue({ success: true, position: 1 }),
        tryMatch: vi.fn().mockResolvedValue(null),
        queueDepth: vi.fn().mockResolvedValue(1),
        isInQueue: vi.fn().mockResolvedValue(false),
        isInDuel: vi.fn().mockResolvedValue(false),
        getPlayerQueueInfo: vi.fn().mockResolvedValue(null),
        removePlayer: vi.fn().mockResolvedValue({ success: true }),
      } as unknown as HandlerDeps['matchmaking'],
      publicClient: {
        readContract: vi.fn().mockImplementation(
          async ({ functionName }: { functionName: string }) => {
            if (functionName === 'balances') return Promise.resolve(100_000_000n);
            if (functionName === 'inDuel') return Promise.resolve(false);
            return Promise.resolve(0n);
          },
        ),
      } as unknown as HandlerDeps['publicClient'],
      bus: { emit: vi.fn() } as unknown as HandlerDeps['bus'],
    } as unknown as HandlerDeps);

    scheduleBotMatch(TIER_1, COIN_FLIP, deps, PLAYER_A);

    // Use runAllTimersAsync to properly handle async callbacks inside setTimeout.
    await vi.runAllTimersAsync();

    // dispatchBotOfferMock must be called (consent flow dispatched).
    expect(dispatchBotOfferMock).toHaveBeenCalledTimes(1);

    // Verify args.
    const callArgs = dispatchBotOfferMock.mock.calls[0]!;
    expect(callArgs[0]).toBe(PLAYER_A); // human address
    expect(callArgs[1]).toBe(TIER_1); // tier
  });
});