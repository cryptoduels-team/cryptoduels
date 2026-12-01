/**
 * Shared BotDeps factory for worker tests.
 *
 * Creates a fully-mocked BotDeps (subset of HandlerDeps) with sensible defaults.
 * After ADR-0036: the saga no longer calls duelCreator.createDuel.
 * The saga uses sessions.notifyPlayer (match:commit_required) instead.
 * Failure injection for saga compensation: provide onChainDuelCheck.
 */

import type { WalletClient } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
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
      readContract: vi
        .fn()
        .mockImplementation(
          ({ functionName, args }: { functionName: string; args?: unknown[] }) => {
            if (functionName === 'balances') return Promise.resolve(DEFAULT_BALANCE);
            if (functionName === 'inDuel') return Promise.resolve(false);
            if (functionName === 'queueEntryOf') {
              // No live entry (amount 0 = none): every pairing path exercises the
              // full sign flow. NOTE: expiry must be 0 — fake timers make
              // Date.now()≈0 and a large expiry would read as a LIVE mismatched
              // entry and skip the pairing. Tests needing a specific entry state
              // override readContract entirely.
              void args;
              return Promise.resolve({ amount: 0n, expiresAt: 0n, tier: 0, gameType: 0 });
            }
            return Promise.resolve(0n);
          },
        ),
      // B1 (bot-consent-settlement-fix): the bot signs its own enterQueue
      // before announcing the pairing. Defaults: funded gas wallet + simulate
      // success so pairing tests keep running. The entry pre-flight reports
      // "no live entry" (tier/gameType -1) so every test path exercises the
      // full sign flow rather than the idempotent pass.
      getBalance: vi.fn().mockResolvedValue(10n ** 18n),
      simulateContract: vi.fn().mockResolvedValue({ request: { functionName: 'enterQueue' } }),
      waitForTransactionReceipt: vi
        .fn()
        .mockResolvedValue({ status: 'success', blockNumber: 100n, gasUsed: 60_000n }),
    } as unknown as BotDeps['publicClient'],
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      // B1: the bot signs its own enterQueue before announcing the pairing —
      // pairing tests need a usable bot wallet. Tests for the no-wallet case
      // (bot cannot settle → no announcement) override botPrivateKey: ''.
      botPrivateKey: `0x${'ab'.repeat(32)}`,
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      ...overrides?.config,
    } as unknown as BotDeps['config'],
    onChainDuelCheck: overrides?.onChainDuelCheck,
    // B1: inject a mock bot wallet so executeBotMatch never builds a real
    // viem HTTP WalletClient (bot-recovery-wallet) inside unit tests — the
    // real client would hit the network on writeContract. Production passes
    // nothing and getBotWalletClient builds the real client from the key.
    botWalletClient: overrides?.botWalletClient ?? {
      client: {
        writeContract: vi.fn().mockResolvedValue(`0x${'aa'.repeat(32)}`),
      } as unknown as WalletClient,
      account: { address: BOT } as unknown as PrivateKeyAccount,
    },
    ...overrides,
  } as BotDeps;
}
