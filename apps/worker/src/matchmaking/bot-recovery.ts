/**
 * Bot self-healing — orchestrates cancel of stuck on-chain duels.
 *
 * Sub-modules:
 *   bot-recovery-scan.ts       — finds the stuck duel (duel-counter walk + guards)
 *   bot-recovery-wallet.ts     — bot WalletClient creation/cache
 *   bot-recovery-timeout.ts    — TimeoutError + withTimeout helper
 *   bot-recovery-shared-state  — Redis-backed shared state + process-local fallback
 *   bot-recovery-redis-keys    — Redis key builders + TTL constants
 *
 * This file owns: rate-limiter state, the recovery orchestration flow, the
 * on-chain cancelDuel transaction path, and the failure-disable bookkeeping.
 * Counters are stored in Redis when a redis client is provided via deps.
 */

import {
  BaseError,
  ContractFunctionRevertedError,
  formatEther,
  type PublicClient,
  type WalletClient,
} from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { scanForStuckDuel } from './bot-recovery-scan.js';
import {
  checkCooldown,
  clearBotRecoveryState,
  incrementFailureAndCheck,
  isLocalBotDisabled,
  recordAttemptTimestamp,
  resetLocalState,
  setBotDisabled,
} from './bot-recovery-shared-state.js';
import { isTimeoutError } from './bot-recovery-timeout.js';
import { getBotWalletClient, resetBotWalletClient } from './bot-recovery-wallet.js';

// ── Recovery constants ──────────────────────────────────────────────

/** Rate limit: at most one recovery attempt per minute. */
const RECOVERY_COOLDOWN_MS = 60_000;

/** Permanently disable the bot after N consecutive recovery failures. */
const MAX_RECOVERY_FAILURES = 3;

/**
 * Minimum blocks to wait between duel creation and cancel — mirrors the
 * contract's `CANCEL_DELAY` constant (300 blocks @ 2s = 10 min Saigon).
 */
const CANCEL_DELAY_BLOCKS = 300n;

/** Minimum RON gas floor for the bot wallet (0.001 RON). */
const MIN_BOT_GAS_WEI = 1_000_000_000_000_000n;

// ── Public API ──────────────────────────────────────────────────────

/** Reset recovery state — exposed for testing */
export function resetBotRecoveryState(): void {
  resetLocalState();
  resetBotWalletClient();
}

export interface RecoveryDeps {
  readonly matchmaking: IMatchmakingQueue;
  readonly publicClient: PublicClient;
  readonly config: Config;
  /** Optional shared Redis — when present, recovery counters are global. */
  readonly redis?: import('ioredis').Redis;
  /** Optional injectable wallet client for testing. */
  readonly walletClient?: { client: WalletClient; account: PrivateKeyAccount };
}

export function isBotDisabledByRecovery(): boolean {
  return isLocalBotDisabled();
}

/**
 * Recover the bot from a stuck on-chain duel.
 * Scan -> find ACTIVE duel -> check CANCEL_DELAY -> cancelDuel -> clear state.
 * Rate-limited (1/min), disables bot after MAX_RECOVERY_FAILURES.
 * Counters are stored in Redis (shared across worker instances).
 *
 * @returns true if recovery succeeded and the bot is ready to match again
 */
export async function attemptBotRecovery(botAddress: string, deps: RecoveryDeps): Promise<boolean> {
  const { redis } = deps;
  const addr = botAddress as string;

  // Check disabled state BEFORE touching the rate-limit clock.
  if (isLocalBotDisabled()) {
    logger.warn('bot:recovery:disabled', { botAddress: addr });
    return false;
  }

  // Check rate limit — atomic GETDEL read.
  const rateLimited = await checkCooldown(addr, redis, RECOVERY_COOLDOWN_MS);
  if (rateLimited) {
    logger.debug('bot:recovery:rate_limited', {
      botAddress: addr,
      note: 'within cooldown window',
    });
    return false;
  }

  // Record attempt timestamp atomically.
  await recordAttemptTimestamp(addr, redis);

  logger.info('bot:recovery:start', { botAddress: addr });

  try {
    const outcome = await scanForStuckDuel(addr as `0x${string}`, deps);
    if (!outcome) return false;
    if (!outcome.result) {
      if (outcome.scannedSuccessfully > 0 || outcome.nonTimeoutErrors > 0) {
        await incrementFailureAndCheck(addr, redis, MAX_RECOVERY_FAILURES);
      }
      return false;
    }

    const { duelId: stuckDuelId, createdBlock } = outcome.result;

    const currentBlock = await deps.publicClient.getBlockNumber();
    const requiredBlock = createdBlock + CANCEL_DELAY_BLOCKS;
    if (currentBlock <= requiredBlock) {
      logger.warn('bot:recovery:cancel_too_early', {
        botAddress: addr,
        duelId: stuckDuelId.toString(),
        currentBlock: currentBlock.toString(),
        requiredBlock: requiredBlock.toString(),
        blocksRemaining: (requiredBlock - currentBlock + 1n).toString(),
      });
      return false;
    }

    const botWallet = deps.walletClient ?? getBotWalletClient(deps.config);
    if (!botWallet) {
      logger.error('bot:recovery:no_private_key', {
        botAddress: addr,
        duelId: stuckDuelId.toString(),
        note: 'BOT_PRIVATE_KEY not set. Run scripts/cancel-bot-duel.ts manually.',
      });
      await incrementFailureAndCheck(addr, redis, MAX_RECOVERY_FAILURES);
      return false;
    }

    const botRonBalance = await deps.publicClient.getBalance({ address: addr as `0x${string}` });
    if (botRonBalance < MIN_BOT_GAS_WEI) {
      logger.error('bot:recovery:insufficient_gas', {
        botAddress: addr,
        ronBalance: formatEther(botRonBalance),
        duelId: stuckDuelId.toString(),
        required: formatEther(MIN_BOT_GAS_WEI),
      });
      await incrementFailureAndCheck(addr, redis, MAX_RECOVERY_FAILURES);
      return false;
    }

    return await executeCancelDuel(stuckDuelId, addr as `0x${string}`, botWallet, deps, redis);
  } catch (err) {
    logger.error('bot:recovery:failed', {
      botAddress: addr,
      error: err instanceof Error ? err.message : String(err),
    });
    if (!isTimeoutError(err)) {
      await incrementFailureAndCheck(addr, redis, MAX_RECOVERY_FAILURES);
    }
    return false;
  }
}

// @security Cancels stuck duel on-chain via bot wallet. Returns escrowed funds to players.
/** Execute the on-chain cancelDuel transaction and handle results. Returns true on success. */
async function executeCancelDuel(
  duelId: bigint,
  botAddress: `0x${string}`,
  botWallet: { client: WalletClient; account: PrivateKeyAccount },
  deps: RecoveryDeps,
  redis: import('ioredis').Redis | undefined,
): Promise<boolean> {
  logger.info('bot:recovery:cancelling', {
    action: 'bot_cancel_duel',
    botAddress,
    duelId: duelId.toString(),
  });

  try {
    const { request } = await deps.publicClient.simulateContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'cancelDuel',
      args: [duelId],
      account: botWallet.account,
    });

    const txHash = await botWallet.client.writeContract(request);

    logger.info('bot:recovery:tx_sent', {
      action: 'bot_cancel_duel_tx',
      botAddress,
      duelId: duelId.toString(),
      txHash,
    });

    const receipt = await deps.publicClient.waitForTransactionReceipt({
      hash: txHash,
      timeout: 30_000,
    });

    if (receipt.status === 'success') {
      logger.info('bot:recovery:tx_confirmed', {
        action: 'bot_cancel_duel_confirmed',
        botAddress,
        duelId: duelId.toString(),
        txHash,
        blockNumber: receipt.blockNumber.toString(),
        gasUsed: receipt.gasUsed.toString(),
      });
      await clearBotLocalState(botAddress, deps);
      await clearBotRecoveryState(botAddress as string, redis);
      logger.info('bot:recovery:complete', {
        botAddress,
        duelId: duelId.toString(),
        note: 'Bot cancelled stuck duel — ready to match again',
      });
      return true;
    }

    logger.error('bot:recovery:tx_reverted', {
      botAddress,
      duelId: duelId.toString(),
      txHash,
    });
    await incrementFailureAndCheck(botAddress as string, redis, MAX_RECOVERY_FAILURES);
    return false;
  } catch (txErr) {
    await handleCancelError(txErr, duelId, botAddress, deps, redis);
    return false;
  }
}

/**
 * Extract the custom error name from a viem revert, preferring the structured
 * `ContractFunctionRevertedError.data.errorName` decoded from the contract ABI.
 */
function extractRevertName(err: unknown): string {
  if (err instanceof BaseError) {
    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (typeof name === 'string' && name.length > 0) return name;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * Route a failed cancelDuel revert into the right audit log + state update.
 *
 * `NotDuelParticipant` disables the bot IMMEDIATELY — it signals a config
 * mismatch (wrong BOT_ADDRESS) that will never self-heal by retrying.
 */
async function handleCancelError(
  err: unknown,
  duelId: bigint,
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
  redis: import('ioredis').Redis | undefined,
): Promise<void> {
  const revertName = extractRevertName(err);
  const rawMsg = err instanceof Error ? err.message : String(err);
  const matches = (name: string): boolean => revertName === name || rawMsg.includes(name);
  const addr = botAddress as string;

  if (matches('DuelNotActive')) {
    logger.warn('bot:recovery:already_resolved', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Duel already resolved/cancelled — clearing local state',
    });
    await clearBotLocalState(botAddress, deps);
    if (redis) {
      const { FAILURE_KEY } = await import('./bot-recovery-redis-keys.js');
      await redis.del(FAILURE_KEY(addr));
    }
    // Reset failure counter and disabled flag
    // Reset the SHARED state.  The counters moved to
    // bot-recovery-shared-state, so writing to a module-local variable here
    // would forgive nothing: the failure count and the disabled flag would
    // survive a clean outcome and the bot could stay disabled forever.
    resetLocalState();
    return;
  }

  if (matches('CancelTooEarly')) {
    logger.warn('bot:recovery:cancel_too_early_revert', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Contract says too early — will retry next cycle',
    });
    return;
  }

  if (matches('NotDuelParticipant')) {
    setBotDisabled(addr, redis);
    logger.error('bot:recovery:not_participant_disabled', {
      botAddress,
      duelId: duelId.toString(),
      note: 'CRITICAL: Bot address mismatch — bot disabled permanently. Fix BOT_ADDRESS config and restart.',
    });
    return;
  }

  logger.error('bot:recovery:tx_failed', {
    botAddress,
    duelId: duelId.toString(),
    error: rawMsg,
    revertName: revertName === rawMsg ? undefined : revertName,
  });
  await clearBotLocalState(botAddress, deps);
  await incrementFailureAndCheck(addr, redis, MAX_RECOVERY_FAILURES);
}

// Process-local state needed by handleCancelError for DuelNotActive path.

/** Clear matchmaking local state after on-chain cancel. */
async function clearBotLocalState(botAddress: `0x${string}`, deps: RecoveryDeps): Promise<void> {
  try {
    await deps.matchmaking.clearDuel(botAddress);
    await deps.matchmaking.removePlayer(botAddress);
    logger.debug('bot:recovery:matchmaking_cleared', { botAddress });
  } catch (err) {
    logger.error('bot:recovery:matchmaking_clear_failed', {
      botAddress,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
