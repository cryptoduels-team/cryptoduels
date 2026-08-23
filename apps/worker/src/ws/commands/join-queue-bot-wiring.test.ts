/**
 * RED contract: join-queue must pass duelState + deliveryManager + vaultAddress
 * into scheduleBotMatch so the bot's executeBotMatch can build onReceiptSuccess.
 *
 * Regression (PR #1053, live QA): the human joins queue → scheduleBotMatch was
 * given a `sharedDeps` that omitted duelState/deliveryManager/vaultAddress.
 * BotDeps marks them optional, so it compiled — but buildOnReceiptSuccess got
 * undefined duelState → no fast-path → the on-chain duel was created (escrow
 * debited) but never materialized → the EventProcessor (~3.5 min) was too slow,
 * the frontend failed at 10s ("no se pudo emparejar"), and the USDC stayed
 * escrowed until the reaper. This test pins the wiring so that path can't
 * silently regress again.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { makeWs } from '../../__tests__/factories/mock-ws.js';

// Mock scheduleBotMatch so we can inspect the deps received without running
// the real timer / executeBotMatch flow.
const scheduleBotMatchMock = vi.fn();
const cancelBotMatchMock = vi.fn();
vi.mock('../../matchmaking/bot.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../matchmaking/bot.js')>();
  return {
    ...actual,
    scheduleBotMatch: (...args: unknown[]) => scheduleBotMatchMock(...args),
    cancelBotMatch: (...args: unknown[]) => cancelBotMatchMock(...args),
  };
});

import { handleJoinQueue } from './join-queue.js';

describe('handleJoinQueue → bot wiring (fast-path deps)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scheduleBotMatchMock.mockReset();
    cancelBotMatchMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('W1 — sole player in queue → scheduleBotMatch receives duelState+deliveryManager+vaultAddress', async () => {
    const ws = makeWs(PLAYER_A);
    const deliveryManagerMock = { trackCritical: vi.fn() } as never;
    const deps = makeHandlerDeps({ deliveryManager: deliveryManagerMock });

    await handleJoinQueue(ws, { tier: TIER_1, gameType: COIN_FLIP }, deps as never);

    // No immediate match → bot must be scheduled
    expect(scheduleBotMatchMock).toHaveBeenCalled();

    const botDeps = scheduleBotMatchMock.mock.calls[0][2] as Record<string, unknown>;
    // The fast-path contract: these three must be present so the bot can
    // materialize the duel on receipt success (match:found <2s).
    expect(botDeps.duelState).toBeDefined();
    expect(botDeps.deliveryManager).toBe(deliveryManagerMock);
    expect(botDeps.vaultAddress).toBeDefined();
  });
});
