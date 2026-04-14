/**
 * Bot self-healing — cancel stuck on-chain duels using BOT_PRIVATE_KEY.
 *
 * Creates a WalletClient from BOT_PRIVATE_KEY and calls cancelDuel(duelId)
 * as the bot (a duel participant), bypassing the NotDuelParticipant check.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/src/types/duel.js';
import { createWalletClient, formatEther, http, type PublicClient, type WalletClient } from 'viem';
import { type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';

// ── RPC timeout constants ───────────────────────────────────────────

const RPC_CALL_TIMEOUT_MS = 5_000;
const SCAN_GLOBAL_TIMEOUT_MS = 30_000;

/** Race a promise against a timer. Timer uses .unref() to avoid blocking shutdown. */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      const t = setTimeout(() => reject(new Error(`Timeout: ${label} after ${ms}ms`)), ms);
      if (typeof t === 'object' && 'unref' in t) (t as NodeJS.Timeout).unref();
    }),
  ]);
}

/** Check if an error message indicates a timeout / network issue. */
function isTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('Timeout') || msg.includes('timed out');
}

// ── Recovery state ──────────────────────────────────────────────────

/** Timestamp of last recovery attempt (rate-limited to 1 per minute) */
let lastRecoveryAttemptMs = 0;
const RECOVERY_COOLDOWN_MS = 60_000;

/** Consecutive recovery failures — disables bot after threshold */
let recoveryFailures = 0;
const MAX_RECOVERY_FAILURES = 3;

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
  cachedBotWalletClient = null;
  cachedBotAccount = null;
}

// ── Cached bot wallet client (lazy-init from BOT_PRIVATE_KEY) ────────

let cachedBotWalletClient: WalletClient | null = null;
let cachedBotAccount: PrivateKeyAccount | null = null;

/** Chain definitions (duplicated to avoid circular imports). */
const SAIGON_CHAIN = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  testnet: true,
} as const;

const RONIN_CHAIN = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://api.roninchain.com/rpc'] } },
} as const;

/** Get or create the bot's WalletClient. Returns null if BOT_PRIVATE_KEY missing. */
function getBotWalletClient(
  config: Pick<Config, 'botPrivateKey' | 'chainId' | 'roninRpcUrl'>,
): { client: WalletClient; account: PrivateKeyAccount } | null {
  if (cachedBotWalletClient && cachedBotAccount) {
    return { client: cachedBotWalletClient, account: cachedBotAccount };
  }

  if (!config.botPrivateKey) {
    return null;
  }

  try {
    const account = privateKeyToAccount(config.botPrivateKey as `0x${string}`);
    const chain = config.chainId === 2020 ? RONIN_CHAIN : SAIGON_CHAIN;
    const client = createWalletClient({
      chain,
      account,
      transport: http(config.roninRpcUrl, { timeout: 15_000 }),
    });

    cachedBotWalletClient = client;
    cachedBotAccount = account;

    logger.info('bot:wallet_client_created', {
      botAddress: account.address,
      chainId: config.chainId,
    });

    return { client, account };
  } catch (err) {
    logger.error('bot:wallet_client_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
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
    const scanResult = await scanForStuckDuel(botAddress, deps);
    if (!scanResult) return false; // already logged inside

    const { duelId: stuckDuelId, createdBlock } = scanResult;

    // Check CANCEL_DELAY (100 blocks) — the contract reverts if too early
    const currentBlock = await deps.publicClient.getBlockNumber();
    const requiredBlock = createdBlock + 100n; // CANCEL_DELAY = 100

    if (currentBlock <= requiredBlock) {
      const blocksRemaining = requiredBlock - currentBlock + 1n;
      logger.warn('bot:recovery:cancel_too_early', {
        botAddress,
        duelId: stuckDuelId.toString(),
        currentBlock: currentBlock.toString(),
        requiredBlock: requiredBlock.toString(),
        blocksRemaining: blocksRemaining.toString(),
        note: `Wait ~${blocksRemaining.toString()} blocks (~${(Number(blocksRemaining) * 3).toString()}s)`,
      });
      return false; // Don't increment failure — expected, retry next cycle
    }

    // Get bot wallet client — required for signing cancelDuel
    // Use injected wallet if provided (testing/production flexibility)
    const botWallet = deps.walletClient ?? getBotWalletClient(deps.config);
    if (!botWallet) {
      logger.error('bot:recovery:no_private_key', {
        botAddress,
        duelId: stuckDuelId.toString(),
        note: 'CRITICAL: BOT_PRIVATE_KEY not set. Run cancel-bot-duel.ts manually.',
      });
      incrementFailure(botAddress);
      return false;
    }

    // Verify bot has enough RON for gas (at least 0.001 RON)
    const botRonBalance = await deps.publicClient.getBalance({ address: botAddress });
    if (botRonBalance < 1_000_000_000_000_000n) {
      logger.error('bot:recovery:insufficient_gas', {
        botAddress,
        ronBalance: formatEther(botRonBalance),
        duelId: stuckDuelId.toString(),
        note: 'Bot wallet needs RON for gas to cancel duel',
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
    // Don't increment failure for timeout/network errors
    if (!isTimeoutError(err)) {
      incrementFailure(botAddress);
    }
    return false;
  }
}

interface ScanResult {
  readonly duelId: bigint;
  readonly createdBlock: bigint;
}

/** Scan recent duels to find the bot's stuck ACTIVE duel. */
async function scanForStuckDuel(
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
): Promise<ScanResult | null> {
  try {
    return await withTimeout(
      scanForStuckDuelInner(botAddress, deps),
      SCAN_GLOBAL_TIMEOUT_MS,
      'scanForStuckDuel global',
    );
  } catch (err) {
    if (isTimeoutError(err)) {
      logger.warn('bot:recovery:scan_global_timeout', { botAddress });
      return null; // Timeout is not a recovery failure
    }
    throw err; // Re-throw non-timeout errors
  }
}

/** Inner scan logic — wrapped by global timeout in scanForStuckDuel. */
async function scanForStuckDuelInner(
  botAddress: `0x${string}`,
  deps: RecoveryDeps,
): Promise<ScanResult | null> {
  const duelCounter = (await deps.publicClient.readContract({
    address: deps.config.vaultAddress,
    abi: vaultAbi,
    functionName: 'duelCounter',
  })) as bigint;

  if (duelCounter === 0n) {
    logger.warn('bot:recovery:no_duels', { botAddress });
    incrementFailure(botAddress);
    return null;
  }

  const scanCount = duelCounter < 20n ? Number(duelCounter) : 20;
  const startId = duelCounter;

  let scannedSuccessfully = 0;

  for (let i = 0; i < scanCount; i++) {
    const duelId = startId - BigInt(i);
    if (duelId <= 0n) break;

    try {
      const onChainDuel = await withTimeout(
        deps.publicClient.readContract({
          address: deps.config.vaultAddress,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duelId],
        }),
        RPC_CALL_TIMEOUT_MS,
        `readContract duel ${duelId}`,
      );

      scannedSuccessfully++;
      const tuple = onChainDuel as readonly unknown[];
      const player1 = (tuple[DUEL_FIELD.PLAYER1] as string).toLowerCase();
      const player2 = (tuple[DUEL_FIELD.PLAYER2] as string).toLowerCase();

      if (player1 === botAddress || player2 === botAddress) {
        const status = Number(tuple[DUEL_FIELD.STATUS]);
        if (status === ON_CHAIN_STATUS.ACTIVE) {
          const createdBlock = tuple[DUEL_FIELD.CREATED_BLOCK] as bigint;
          logger.warn('bot:recovery:stuck_duel_found', {
            botAddress,
            duelId: duelId.toString(),
            createdBlock: createdBlock.toString(),
          });
          return { duelId, createdBlock };
        }
      }
    } catch (err) {
      if (isTimeoutError(err)) {
        logger.warn('bot:recovery:rpc_timeout', {
          duelId: duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
        });
        continue; // Skip this duel, don't count as failure
      }
      logger.error('bot:recovery:scan_error', {
        duelId: duelId.toString(),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  logger.warn('bot:recovery:no_active_duel_found', { botAddress, scanned: scanCount });
  // Only increment failure if we successfully scanned some duels (not all timeouts)
  if (scannedSuccessfully > 0) {
    incrementFailure(botAddress);
  }
  return null;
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
