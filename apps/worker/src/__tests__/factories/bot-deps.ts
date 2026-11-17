/**
 * Shared BotDeps factory for worker tests.
 *
 * Creates a fully-mocked BotDeps (subset of HandlerDeps) with sensible defaults.
 * After ADR-0036: the saga no longer calls duelCreator.createDuel.
 * The saga uses sessions.notifyPlayer (match:commit_required) instead.
 * Failure injection for saga compensation: provide onChainDuelCheck.
 */

import { vi } from 'vitest';
import type { BotDeps } from '../../matchmaking/bot.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { BOT, BOT_DELAY, CHAIN_ID, DEFAULT_BALANCE, RPC_URL, VAULT } from './constants.js';

/**
 * Create a BotDeps object with sensible defaults for testing.
 *
 * Uses real MatchmakingQueue (in-memory). All I/O deps are mocked.
 * Supports deep overrides for config and onChainDuelCheck injection.
 */
export function makeBotDeps(
  overrides?: Partial<BotDeps> & {
    onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
  },
): BotDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as BotDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as unknown as BotDeps['sessions'],
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as unknown as BotDeps['publicClient'],
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as unknown as BotDeps['config'],
    onChainDuelCheck: overrides?.onChainDuelCheck,
    ...overrides,
  } as BotDeps;
}
