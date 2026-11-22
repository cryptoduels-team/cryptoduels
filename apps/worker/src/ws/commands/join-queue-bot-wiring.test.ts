/**
 * Liveness contract (odd/tasks/bot-fallback-liveness.md T1): join-queue must NOT
 * schedule a bot on join. The bot fires ONLY from the queue-timeout handler
 * (executeBotMatch), which receives the same fast-path deps contract that
 * scheduleBotMatch used to receive (PR #1053 regression guard, kept against
 * the new call site).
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

describe('handleJoinQueue → bot wiring (fast-path deps)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    scheduleBotMatchMock.mockReset();
    cancelBotMatchMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('W1 — sole player in queue → NO scheduled bot on join (liveness gate T1)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps({});

    await handleJoinQueue(ws, { tier: TIER_1, gameType: CHESS }, deps as never);

    // T1: the widening window race must never be interrupted — no timer.
    expect(scheduleBotMatchMock).not.toHaveBeenCalled();
  });
});
