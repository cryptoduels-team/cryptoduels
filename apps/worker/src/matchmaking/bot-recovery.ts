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
import { isTimeoutError } from './bot-recovery-timeout.js';
import { getBotWalletClient, resetBotWalletClient } from './bot-recovery-wallet.js';

// ── Recovery constants ──────────────────────────────────────────────

/** Rate limit: at most one recovery attempt per minute. */
const RECOVERY_COOLDOWN_MS = 60_000;

/** Permanently disable the bot after N consecutive recovery failures. */
const MAX_RECOVERY_FAILURES = 3;

/**
 * Minimum blocks to wait between duel creation and cancel — mirrors the
 * contract's `CANCEL_DELAY` constant (Ronin L2 @ ~150ms blocks ≈ 5 min).
 * Cancelling earlier reverts with `CancelTooEarly`, so we short-circuit
 * before wasting a tx.
 */
const CANCEL_DELAY_BLOCKS = 2000n;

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
  // Check disabled state BEFORE touching the rate-limit clock so a disabled bot
  // doesn't consume its cooldown window on every poll (would skew observability
  // and delay the first legitimate attempt after re-enable).
  if (botDisabledByRecovery) {
    logger.warn('bot:recovery:disabled', { botAddress });
    return false;
  }

  const now = Date.now();
  if (now - lastRecoveryAttemptMs < RECOVERY_COOLDOWN_MS) {
    logger.debug('bot:recovery:rate_limited', {
      botAddress,
      cooldownRemainingMs: RECOVERY_COOLDOWN_MS - (now - lastRecoveryAttemptMs),
    });
    return false;
  }
  lastRecoveryAttemptMs = now;

  logger.info('bot:recovery:start', { botAddress, attempt: recoveryFailures + 1 });

  try {
    const outcome = await scanForStuckDuel(botAddress, deps);
    // null = global scan timeout → transient, no penalty, retry next cycle.
    if (!outcome) return false;
    // outcome.result = null → scan completed but no stuck duel found.
    // Penalize only when the scan actually made observations (successful reads
    // OR non-transient errors); pure-timeout passes don't count as progress.
    if (!outcome.result) {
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

/**
 * Extract the custom error name from a viem revert, preferring the structured
 * `ContractFunctionRevertedError.data.errorName` decoded from the contract ABI.
 * Falls back to the raw message string for wrapped / non-standard errors.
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
 * Prefers ABI-decoded error names (robust across viem error message changes)
 * but still matches against the raw string as a fallback for wrapped errors.
 *
 * `NotDuelParticipant` disables the bot IMMEDIATELY — it signals a config
 * mismatch (wrong BOT_ADDRESS) that will never self-heal by retrying.
 */
async function handleCancelError(
  err: unknown,
  duelId: bigint,
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
): Promise<void> {
  const revertName = extractRevertName(err);
  const rawMsg = err instanceof Error ? err.message : String(err);
  const matches = (name: string): boolean => revertName === name || rawMsg.includes(name);

  if (matches('DuelNotActive')) {
    logger.warn('bot:recovery:already_resolved', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Duel already resolved/cancelled — clearing local state',
    });
    await clearBotLocalState(botAddress, deps);
    recoveryFailures = 0;
    return;
  }

  if (matches('CancelTooEarly')) {
    logger.warn('bot:recovery:cancel_too_early_revert', {
      botAddress,
      duelId: duelId.toString(),
      note: 'Contract says too early — will retry next cycle',
    });
    // Don't increment failure count — transient by definition
    return;
  }

  if (matches('NotDuelParticipant')) {
    // Unrecoverable config error — disable immediately instead of burning
    // through retries. Ops needs to fix BOT_ADDRESS before the bot can run.
    botDisabledByRecovery = true;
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
  // Clear local state so bot doesn't stay stuck in matchmaking;
  // on-chain recovery will be retried next cycle.
  await clearBotLocalState(botAddress, deps);
  incrementFailure(botAddress);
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
