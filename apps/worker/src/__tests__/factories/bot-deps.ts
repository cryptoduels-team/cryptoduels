/**
 * Shared BotDeps factory for worker tests.
 *
 * Creates a fully-mocked BotDeps (subset of HandlerDeps) with sensible defaults.
 */

import { vi } from 'vitest';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { BotDeps } from '../../matchmaking/bot.js';
import {
  BOT,
  BOT_DELAY,
  VAULT,
  CHAIN_ID,
  RPC_URL,
  DEFAULT_BALANCE,
} from './constants.js';

/**
 * Create a BotDeps object with sensible defaults for testing.
 *
 * Uses real MatchmakingQueue (in-memory). All I/O deps are mocked.
 * Supports deep overrides for config.
 */
export function makeBotDeps(overrides?: Partial<BotDeps>): BotDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    duelCreator: { createDuel: vi.fn().mockResolvedValue(undefined) } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: any) => {
        if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as any,
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as any,
    ...overrides,
  };
}
