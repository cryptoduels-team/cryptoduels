/**
 * Bot wiring contract (bot-dev-autoplay S1/S2 — director 2026-12-05,
 * supersedes the old liveness-only gate): handleJoinQueue MUST schedule the
 * bot on join (the bot is a regular queue player, pairing after
 * BOT_MATCH_DELAY_MS with no consent step). The call site receives the typed
 * BotMatchDeps adapter (toBotMatchDeps) — PR #1053's fast-path regression
 * guard, kept against the new contract.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { makeWs } from '../../__tests__/factories/mock-ws.js';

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

describe('handleJoinQueue → bot wiring (regular-player contract)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scheduleBotMatchMock.mockReset();
    cancelBotMatchMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('W1 — sole player in queue → bot scheduled on join (regular player, no consent)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps({});

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps as never);

    // bot-dev-autoplay S2: the join schedules the bot (it joins the queue
    // like a player after the delay and pairs the waiting human directly).
    expect(scheduleBotMatchMock).toHaveBeenCalledTimes(1);
  });
});
