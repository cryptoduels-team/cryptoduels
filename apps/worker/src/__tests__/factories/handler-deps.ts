/**
 * Shared HandlerDeps factory for worker tests.
 *
 * Creates a fully-mocked HandlerDeps with sensible defaults.
 * All fields can be overridden via the `overrides` parameter.
 */

import { vi } from 'vitest';
import { DuelStateManager } from '../../duels/state.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../../ws/handlers.js';
import { BOT, BOT_DELAY, CHAIN_ID, DEFAULT_BALANCE, RPC_URL, VAULT } from './constants.js';

/**
 * Create a HandlerDeps object with sensible defaults for testing.
 *
 * Uses real MatchmakingQueue and DuelStateManager (in-memory).
 * All I/O deps are mocked. Supports deep overrides for config.
 */
export function makeHandlerDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  const duelStateInstance = overrides?.duelState ?? new DuelStateManager();
  // Spy on addDuel so Vitest matchers like .toHaveBeenCalledWith work on it.
  const addDuelSpy = vi.spyOn(duelStateInstance, 'addDuel');

  return {
    redis: {
      set: vi.fn().mockResolvedValue('OK'),
      hgetall: vi.fn().mockResolvedValue({}),
      zrank: vi.fn().mockResolvedValue(0),
      zrange: vi.fn().mockResolvedValue([]),
    } as unknown as HandlerDeps['redis'],
    matchmaking: queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as HandlerDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
      getWs: vi.fn(),
    } as unknown as HandlerDeps['sessions'],
    siweVerifier: {} as unknown as HandlerDeps['siweVerifier'],
    duelState: {
      ...duelStateInstance,
      addDuel: addDuelSpy as never,
    } as unknown as DuelStateManager,
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: BOT_DELAY,
      maxQueueWaitMs: 60_000,
      vaultAddress: VAULT,
      // B1: the bot signs its own enterQueue before announcing the pairing —
      // pairing tests need a usable bot wallet. Tests for the no-wallet case
      // override botPrivateKey: '' AND botWalletClient: undefined.
      botPrivateKey: `0x${'ab'.repeat(32)}`,
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as unknown as HandlerDeps['config'],
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
        if (functionName === 'inDuel') return Promise.resolve(false);
        // No live entry (amount 0): pairing tests exercise the full sign flow.
        if (functionName === 'queueEntryOf')
          return Promise.resolve({ amount: 0n, expiresAt: 0n, tier: 0, gameType: 0 });
        return Promise.resolve(0n);
      }),
      // B1: funded gas wallet + successful simulate/wait so the bot signs.
      getBalance: vi.fn().mockResolvedValue(10n ** 18n),
      simulateContract: vi.fn().mockResolvedValue({ request: { functionName: 'enterQueue' } }),
      waitForTransactionReceipt: vi
        .fn()
        .mockResolvedValue({ status: 'success', blockNumber: 100n, gasUsed: 60_000n }),
    } as unknown as HandlerDeps['publicClient'],
    // B1: mock bot wallet — never build the real viem HTTP client in unit
    // tests. Production passes nothing; getBotWalletClient builds it from the
    // key.
    botWalletClient: {
      client: {
        writeContract: vi.fn().mockResolvedValue(`0x${'aa'.repeat(32)}`),
      } as never,
      account: { address: BOT } as never,
    },
    bus: { emit: vi.fn() } as unknown as HandlerDeps['bus'],
    playerMutex: undefined,
    ...overrides,
  };
}
