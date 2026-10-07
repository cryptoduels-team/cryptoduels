/**
 * Shared RecoveryDeps factory for bot-recovery tests.
 *
 * Creates mock deps for attemptBotRecovery with scenario-specific options.
 * Provides a minimal mock Redis so the atomic counter path is always exercised
 * (even when the Redis client has no real backend).
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { vi } from 'vitest';
import type { Config } from '../../config.js';
import type { RecoveryDeps } from '../../matchmaking/bot-recovery.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { BOT, CHAIN_ID, RPC_URL } from './constants.js';

const RECOVERY_VAULT = '0x000000000000000000000000000000000000dead' as `0x${string}`;

/**
 * Create a minimal mock Redis that only implements what bot-recovery needs.
 */
export function createMockRedis(): NonNullable<RecoveryDeps['redis']> {
  const store = new Map<string, string>();

  return {
    incr: vi.fn(async (key: string): Promise<number> => {
      const current = Number(store.get(key) ?? '0');
      const next = current + 1;
      store.set(key, String(next));
      return next;
    }),
    set: vi.fn(async (key: string, value: string, ...args: unknown[]): Promise<string> => {
      store.set(key, value);
      return 'OK';
    }),
    expire: vi.fn(async (_key: string, _seconds: number): Promise<number> => 1),
    del: vi.fn(async (...keys: string[]): Promise<number> => {
      for (const key of keys) store.delete(key);
      return keys.length;
    }),
    get: vi.fn(async (key: string): Promise<string | null> => store.get(key) ?? null),
    getdel: vi.fn(async (key: string): Promise<string | null> => {
      const val = store.get(key) ?? null;
      if (val !== null) store.delete(key);
      return val;
    }),
    ping: vi.fn(async (): Promise<string> => 'PONG'),
    flushall: vi.fn(async (): Promise<string> => {
      store.clear();
      return 'OK';
    }),
  } as unknown as NonNullable<RecoveryDeps['redis']>;
}

/**
 * Create mock recovery deps with a stuck active duel.
 *
 * @param opts.createdBlock - Block where the stuck duel was created (default 900n)
 * @param opts.currentBlock - Current block number (default 3000n, must be > createdBlock + 300 for cancel)
 * @param opts.duelCounter - Number of duels on-chain (default 5n)
 * @param opts.cancelSimulateError - If set, simulateContract will reject with this error
 * @param opts.receiptStatus - Transaction receipt status (default 'success')
 * @param opts.botRonBalance - Bot RON balance (default 1 RON)
 * @param opts.redis - Optional pre-created mock Redis to share across multiple deps (for cross-instance consistency)
 */
export function makeRecoveryDeps(opts?: {
  createdBlock?: bigint;
  currentBlock?: bigint;
  duelCounter?: bigint;
  cancelSimulateError?: Error;
  receiptStatus?: 'success' | 'reverted';
  botRonBalance?: bigint;
  redis?: NonNullable<RecoveryDeps['redis']>;
}): RecoveryDeps {
  const {
    createdBlock = 900n,
    currentBlock = 3000n,
    duelCounter = 5n,
    cancelSimulateError,
    receiptStatus = 'success',
    botRonBalance = 1_000_000_000_000_000_000n,
  } = opts ?? {};

  const queue = new MatchmakingQueue();

  const mockDuelTuple = [
    BOT,
    `0x${'11'.repeat(20)}`,
    1_000000n,
    0,
    1,
    DuelStatus.ACTIVE,
    createdBlock,
    `0x${'00'.repeat(32)}`,
  ];

  const publicClient = {
    readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
      if (functionName === 'duelCounter') return Promise.resolve(duelCounter);
      if (functionName === 'duels') return Promise.resolve(mockDuelTuple);
      if (functionName === 'inDuel') return Promise.resolve(true);
      if (functionName === 'balances') return Promise.resolve(100_000000n);
      return Promise.resolve(0n);
    }),
    getBlockNumber: vi.fn().mockResolvedValue(currentBlock),
    getBalance: vi.fn().mockResolvedValue(botRonBalance),
    simulateContract: cancelSimulateError
      ? vi.fn().mockRejectedValue(cancelSimulateError)
      : vi.fn().mockResolvedValue({
          request: { to: RECOVERY_VAULT, data: '0x' },
        }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: receiptStatus,
      blockNumber: currentBlock + 1n,
      gasUsed: 50_000n,
    }),
  } as unknown as RecoveryDeps['publicClient'];

  return {
    matchmaking: queue,
    publicClient,
    config: {
      vaultAddress: RECOVERY_VAULT,
      botPrivateKey: `0x${'ab'.repeat(32)}`,
      chainId: CHAIN_ID,
      roninRpcUrl: RPC_URL,
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: 5_000,
    } as Config,
    redis: opts?.redis ?? createMockRedis(),
  };
}
