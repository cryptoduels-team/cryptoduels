/**
 * Shared RecoveryDeps factory for bot-recovery tests.
 *
 * Creates mock deps for attemptBotRecovery with scenario-specific options.
 */

import { vi } from 'vitest';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { RecoveryDeps } from '../../matchmaking/bot-recovery.js';
import type { Config } from '../../config.js';
import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import { BOT, CHAIN_ID, RPC_URL } from './constants.js';

const RECOVERY_VAULT = '0x000000000000000000000000000000000000dead' as `0x${string}`;

function createMockConfig(): Config {
  return {
    vaultAddress: RECOVERY_VAULT,
    botPrivateKey: '0x' + 'ab'.repeat(32),
    chainId: CHAIN_ID,
    roninRpcUrl: RPC_URL,
    botEnabled: true,
    botAddress: BOT,
    botMatchDelayMs: 5_000,
  } as Config;
}

/**
 * Create mock recovery deps with a stuck active duel.
 *
 * @param opts.createdBlock - Block where the stuck duel was created (default 900n)
 * @param opts.currentBlock - Current block number (default 1100n, must be > createdBlock + 100 for cancel)
 * @param opts.duelCounter - Number of duels on-chain (default 5n)
 * @param opts.cancelSimulateError - If set, simulateContract will reject with this error
 * @param opts.receiptStatus - Transaction receipt status (default 'success')
 * @param opts.botRonBalance - Bot RON balance (default 1 RON)
 */
export function makeRecoveryDeps(opts?: {
  createdBlock?: bigint;
  currentBlock?: bigint;
  duelCounter?: bigint;
  cancelSimulateError?: Error;
  receiptStatus?: 'success' | 'reverted';
  botRonBalance?: bigint;
}): RecoveryDeps {
  const {
    createdBlock = 900n,
    currentBlock = 1100n,
    duelCounter = 5n,
    cancelSimulateError,
    receiptStatus = 'success',
    botRonBalance = 1_000_000_000_000_000_000n, // 1 RON
  } = opts ?? {};

  const queue = new MatchmakingQueue();

  // Build mock duel tuple matching on-chain struct order (see operator/abi.ts)
  const mockDuelTuple = [
    BOT,                              // [0] player1
    '0x' + '11'.repeat(20),          // [1] player2
    1_000000n,                       // [2] amount (1 USDC)
    0,                               // [3] gameType (CoinFlip)
    1,                               // [4] tier
    DuelStatus.ACTIVE,               // [5] status
    createdBlock,                    // [6] createdBlock
    '0x' + '00'.repeat(32),         // [7] vrfRequestHash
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
  } as any;

  return {
    matchmaking: queue,
    publicClient,
    config: createMockConfig(),
  };
}
