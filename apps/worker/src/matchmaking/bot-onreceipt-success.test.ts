/**
 * RED contract: the bot must inject `onReceiptSuccess` into the duel saga
 * when it has duelState/deliveryManager wired, so bot-vs-human duels get the
 * same immediate materialization fast-path as human matches (no ~3.5 min
 * EventProcessor lag). Without this, a bot-creator duel strands the human's
 * escrow until the reaper/EventProcessor catches up.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { MatchmakingQueue } from './queue.js';

const createDuelSagaMock = vi.fn();
vi.mock('../ws/saga/create-duel-saga.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ws/saga/create-duel-saga.js')>();
  return {
    ...actual,
    createDuelSaga: (...args: Parameters<typeof actual.createDuelSaga>) =>
      createDuelSagaMock(...args),
  };
});

import type { BotDeps } from './bot.js';
import { executeBotMatch } from './bot.js';

describe('bot onReceiptSuccess wiring (bot-vs-human fast-path)', () => {
  beforeEach(() => {
    createDuelSagaMock.mockReset();
    createDuelSagaMock.mockResolvedValue(undefined);
  });

  it('B1 -- executeBotMatch injects onReceiptSuccess when duelState+deliveryManager present', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeBotDeps({ matchmaking: queue }) as BotDeps & {
      duelState: unknown;
      deliveryManager: unknown;
      vaultAddress: `0x${string}`;
    };
    deps.duelState = {} as never; // production wires the real DuelStateManager
    deps.deliveryManager = {} as never; // production wires the real DeliveryManager
    deps.vaultAddress = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';

    // Human waiting in queue
    await queue.addPlayer('0x1111111111111111111111111111111111111111', 1, 2);

    // Bot has on-chain balance and is not in a duel
    deps.publicClient.readContract = vi
      .fn()
      .mockImplementation(({ functionName }) =>
        Promise.resolve(functionName === 'balances' ? 1_000_000_000_000_000n : false),
      ) as never;
    deps.duelCreator.createDuel = vi
      .fn()
      .mockResolvedValue(
        '0x00000000000000000000000000000000000000000000000000000000000000aa',
      ) as never;

    await executeBotMatch(1, 2, deps);

    expect(createDuelSagaMock).toHaveBeenCalled();
    const sagaDeps = createDuelSagaMock.mock.calls[0][3] as Record<string, unknown>;
    expect(typeof sagaDeps.onReceiptSuccess).toBe('function');
  });
});
