/**
 * Bot self-healing — orchestrates cancel of stuck on-chain duels.
 *
 * Sub-modules:
 *   bot-recovery-scan.ts    — finds the stuck duel (duel-counter walk + guards)
 *   bot-recovery-wallet.ts  — bot WalletClient creation/cache
 *   bot-recovery-timeout.ts — TimeoutError + withTimeout helper
 *
 * This file owns: rate-limiter state, the recovery orchestration flow, the
 * on-chain cancelDuel transaction path, and the failure-disable bookkeeping.
 */

import { formatEther, type PublicClient, type WalletClient } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { scanForStuckDuel } from './bot-recovery-scan.js';
import { isTimeoutError } from './bot-recovery-timeout.js';
import { getBotWalletClient, resetBotWalletClient } from './bot-recovery-wallet.js';

// ── Recovery constants ──────────────────────────────────────────────

/** Rate limit: at most one recovery attempt per minute. */
const RECOVERY_COOLDOWN_MS = 60_000;

/** Permanently disable the bot after N consecutive recovery failures. */
const MAX_RECOVERY_FAILURES = 3;

/**
 * Minimum blocks to wait between duel creation and cancel — mirrors the
 * contract's `CANCEL_DELAY` constant. Cancelling earlier reverts with
 * `CancelTooEarly`, so we short-circuit before wasting a tx.
 */
const CANCEL_DELAY_BLOCKS = 100n;

/** Minimum RON gas floor for the bot wallet (0.001 RON). Below this cancelDuel cannot be paid. */
const MIN_BOT_GAS_WEI = 1_000_000_000_000_000n;

// ── Recovery state ──────────────────────────────────────────────────

/**
 * NOTE: the three `let` vars below are process-local. In a multi-instance
 * worker deployment, each worker has its own counters. Move to a shared
 * Redis counter if matchmaking ever spans instances for recovery correctness.
 */

/** Timestamp of last recovery attempt (rate-limited to 1 per minute) */
let lastRecoveryAttemptMs = 0;

/** Consecutive recovery failures — disables bot after threshold */
let recoveryFailures = 0;

/** Whether the bot has been disabled due to unrecoverable stuck duel */
let botDisabledByRecovery = false;

export function isBotDisabledByRecovery(): boolean {
  return botDisabledByRecovery;
}

/** Reset recovery state — exposed for testing */
export function resetBotRecoveryState(): void {
  lastRecoveryAttemptMs = 0;
  recoveryFailures = 0;
  botDisabledByRecovery = false;
  resetBotWalletClient();
}

export interface RecoveryDeps {
  readonly matchmaking: IMatchmakingQueue;
  readonly publicClient: PublicClient;
  readonly config: Config;
  readonly walletClient?: { client: WalletClient; account: PrivateKeyAccount };
}

/**
 * Recover the bot from a stuck on-chain duel.
 * Scan -> find ACTIVE duel -> check CANCEL_DELAY -> cancelDuel -> clear state.
 * Rate-limited (1/min), disables bot after MAX_RECOVERY_FAILURES.
 *
 * @returns true if recovery succeeded and the bot is ready to match again
 */
export async function attemptBotRecovery(
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
): Promise<boolean> {
  const now = Date.now();
  if (now - lastRecoveryAttemptMs < RECOVERY_COOLDOWN_MS) {
    logger.debug('bot:recovery:rate_limited', {
      botAddress,
      cooldownRemainingMs: RECOVERY_COOLDOWN_MS - (now - lastRecoveryAttemptMs),
    });
    return false;
  }
  lastRecoveryAttemptMs = now;

  if (botDisabledByRecovery) {
    logger.warn('bot:recovery:disabled', { botAddress });
    return false;
  }

  logger.info('bot:recovery:start', { botAddress, attempt: recoveryFailures + 1 });

  try {
    const outcome = await scanForStuckDuel(botAddress, deps);
    if (!outcome) return false; // global scan timeout — no penalty, retry next cycle
    if (!outcome.result) {
      // Scan finished without finding a stuck duel — penalize only if we made
      // real observations (either scanned duels or saw non-transient errors).
      if (outcome.scannedSuccessfully > 0 || outcome.nonTimeoutErrors > 0) {
        incrementFailure(botAddress);
      }
      return false;
    }

    const { duelId: stuckDuelId, createdBlock } = outcome.result;

    // Check CANCEL_DELAY — contract reverts with CancelTooEarly before this block
    const currentBlock = await deps.publicClient.getBlockNumber();
    const requiredBlock = createdBlock + CANCEL_DELAY_BLOCKS;
    if (currentBlock <= requiredBlock) {
      const blocksRemaining = requiredBlock - currentBlock + 1n;
      logger.warn('bot:recovery:cancel_too_early', {
        botAddress,
        duelId: stuckDuelId.toString(),
        currentBlock: currentBlock.toString(),
        requiredBlock: requiredBlock.toString(),
        blocksRemaining: blocksRemaining.toString(),
      });
      return false; // Expected — retry next cycle, do not increment failure
    }

    // Resolve bot wallet (DI for tests, lazy-init from BOT_PRIVATE_KEY otherwise)
    const botWallet = deps.walletClient ?? getBotWalletClient(deps.config);
    if (!botWallet) {
      logger.error('bot:recovery:no_private_key', {
        botAddress,
        duelId: stuckDuelId.toString(),
        note: 'BOT_PRIVATE_KEY not set. Run scripts/cancel-bot-duel.ts manually.',
      });
      incrementFailure(botAddress);
      return false;
    }

    const botRonBalance = await deps.publicClient.getBalance({ address: botAddress });
    if (botRonBalance < MIN_BOT_GAS_WEI) {
      logger.error('bot:recovery:insufficient_gas', {
        botAddress,
        ronBalance: formatEther(botRonBalance),
        duelId: stuckDuelId.toString(),
        required: formatEther(MIN_BOT_GAS_WEI),
      });
      incrementFailure(botAddress);
      return false;
    }

    return await executeCancelDuel(stuckDuelId, botAddress, botWallet, deps);
  } catch (err) {
    logger.error('bot:recovery:failed', {
      botAddress,
      error: err instanceof Error ? err.message : String(err),
    });
    // Transient timeouts (network flakiness) are not the bot's fault.
    if (!isTimeoutError(err)) {
      incrementFailure(botAddress);
    }
    return false;
  }
}

// @security Cancels stuck duel on-chain via bot wallet. Returns escrowed funds to players.
// Simulation before write prevents revert. Only called when duel is past CANCEL_DELAY.
/** Execute the on-chain cancelDuel transaction and handle results. Returns true on success. */
async function executeCancelDuel(
  duelId: bigint,
  botAddress: `0x${string}`,
  botWallet: { client: WalletClient; account: PrivateKeyAccount },
  deps: RecoveryDeps,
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
      recoveryFailures = 0;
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
    incrementFailure(botAddress);
    return false;
  } catch (txErr) {
    await handleCancelError(txErr, duelId, botAddress, deps);
    return false;
  }
}

/** Parse revert reasons for actionable logging. */
async function handleCancelError(
  err: unknown,
  duelId: bigint,
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
): Promise<void> {
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes('DuelNotActive')) {
    logger.warn('bot:recovery:already_resolved', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Duel already resolved/cancelled — clearing local state',
    });
    await clearBotLocalState(botAddress, deps);
    recoveryFailures = 0;
  } else if (msg.includes('CancelTooEarly')) {
    logger.warn('bot:recovery:cancel_too_early_revert', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Contract says too early — will retry next cycle',
    });
    // Don't increment failure count
  } else if (msg.includes('NotDuelParticipant')) {
    logger.error('bot:recovery:not_participant', {
      botAddress,
      duelId: duelId.toString(),
      note: 'CRITICAL: Bot address mismatch. Check BOT_ADDRESS config.',
    });
    incrementFailure(botAddress);
  } else {
    logger.error('bot:recovery:tx_failed', {
      botAddress,
      duelId: duelId.toString(),
      error: msg,
    });
    // Clear local state so bot doesn't stay stuck in matchmaking
    // On-chain recovery will be retried next cycle
    await clearBotLocalState(botAddress, deps);
    incrementFailure(botAddress);
  }
}

/** Clear matchmaking local state after on-chain cancel. */
async function clearBotLocalState(botAddress: `0x${string}`, deps: RecoveryDeps): Promise<void> {
  try {
    await deps.matchmaking.clearDuel(botAddress);
    // Also remove from queue sorted set if stuck there
    await deps.matchmaking.removePlayer(botAddress);
    logger.debug('bot:recovery:matchmaking_cleared', { botAddress });
  } catch (err) {
    logger.error('bot:recovery:matchmaking_clear_failed', {
      botAddress,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Increment failure counter and disable bot if threshold reached. */
function incrementFailure(botAddress: string): void {
  recoveryFailures++;
  if (recoveryFailures >= MAX_RECOVERY_FAILURES) {
    botDisabledByRecovery = true;
    logger.error('bot:recovery:disabled_permanently', {
      botAddress,
      failures: recoveryFailures,
      note: 'CRITICAL: Bot disabled. Run `npx tsx scripts/cancel-bot-duel.ts`',
    });
  }
}
