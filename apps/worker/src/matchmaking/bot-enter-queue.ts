/**
 * Bot on-chain queue entry — bot-consent-settlement-fix B1.
 *
 * The pairing invariant (enterprise-review #1749, R3 senior gate): a pairing
 * may be announced only when both participants can settle it on-chain.
 * `enterQueue` is msg.sender-only (CryptoDuelsVaultQueue.sol:78) and
 * `createDuelFromQueue` requires `isReadyFor(p2)` for the bot
 * (VaultQueue.sol:206-207) — so the bot MUST sign its own enterQueue for the
 * exact (gameType, tierId) the saga will announce BEFORE any
 * match:commit_required notification, or every bot duel reverts
 * `NotReady(bot)` when the human signs.
 *
 * Transaction path mirrors bot-recovery.ts (simulate → write → wait), the
 * same trust chain the on-chain cancel uses. Gas comes from
 * provider.getFeeData() — never hardcoded (AGENTS invariant; the vault enforces
 * a priority-fee floor via GAS_FLOOR_PRIORITY_FEE). An `AlreadyQueued` revert
 * for the SAME (tier, gameType) is an idempotent pass: the bot already holds a
 * live entry for exactly this pairing.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { formatEther, type PrivateKeyAccount, type WalletClient } from 'viem';
import { logger } from '../logger.js';
import { vaultQueueAbi } from '../operator/abi.js';
import { getBotWalletClient } from './bot-recovery-wallet.js';

/** Minimum RON for gas on the bot wallet (mirrors bot-recovery MIN_BOT_GAS_WEI). */
const MIN_BOT_GAS_WEI = 1_000_000_000_000_000n;

/** Entry TTL on the vault (QUEUE_TTL) — a stale entry is settled on re-enter. */
export interface BotQueueEntry {
  readonly amount: bigint;
  readonly expiresAt: bigint;
  readonly tier: number;
  readonly gameType: number;
}

export interface BotEnterQueueDeps {
  readonly publicClient: {
    readContract(args: {
      address: `0x${string}`;
      abi: unknown;
      functionName: string;
      args?: unknown[];
    }): Promise<unknown>;
    simulateContract(args: {
      address: `0x${string}`;
      abi: unknown;
      functionName: string;
      args?: unknown[];
      account: PrivateKeyAccount;
    }): Promise<{ request: unknown }>;
    waitForTransactionReceipt(args: { hash: `0x${string}`; timeout?: number }): Promise<{
      status: string;
      blockNumber: bigint;
      gasUsed: bigint;
    }>;
    getBalance(args: { address: `0x${string}` }): Promise<bigint>;
  };
  readonly config: {
    readonly vaultAddress: `0x${string}`;
    readonly botPrivateKey: string;
    readonly botAddress?: string;
    readonly chainId: number;
    readonly roninRpcUrl: string;
  };
  /**
   * Test seam — production leaves unset and the bot WalletClient is created
   * from BOT_PRIVATE_KEY (bot-recovery-wallet, same client as recovery).
   */
  readonly walletClient?: { client: WalletClient; account: PrivateKeyAccount };
  /**
   * Test seam for the vault entry read. Production reads
   * `queueEntryOf(botAddress)` (vault-abi VAULT_QUEUE_READ_FRAGMENTS).
   */
  readonly onChainQueueEntry?: (address: `0x${string}`) => Promise<BotQueueEntry | null>;
}

export type BotEnterQueueResult =
  | { ok: true }
  | { ok: false; reason: 'no_wallet' | 'insufficient_gas' | 'tx_failed' | 'preflight_failed' };

/** Read the bot's live queue entry on-chain. Exposed for the seam contract. */
async function readQueueEntry(
  deps: BotEnterQueueDeps,
  botAddress: `0x${string}`,
): Promise<BotQueueEntry | null> {
  if (deps.onChainQueueEntry) return deps.onChainQueueEntry(botAddress);
  const entry = (await deps.publicClient.readContract({
    address: deps.config.vaultAddress,
    abi: vaultQueueAbi,
    functionName: 'queueEntryOf',
    args: [botAddress],
  })) as BotQueueEntry | undefined;
  // An all-zero entry is the "no entry" shape (amount 0, expiry 0).
  if (!entry || entry.amount === 0n) return null;
  return entry;
}

/**
 * Ensure the bot holds a live on-chain queue entry for (tierId, gameType).
 * Idempotent: a live matching entry is a no-op; a live mismatched entry must
 * NOT be overwritten (the matcher already holds the old commitment — same rule
 * the contract enforces with AlreadyQueued). Returns ok:false when the bot
 * cannot safely commit; the caller must NOT announce the pairing.
 */
export async function botEnterQueue(
  tierId: number,
  gameType: GameType,
  tierEntryAmount: bigint,
  deps: BotEnterQueueDeps,
): Promise<BotEnterQueueResult> {
  const cfgAddress = deps.config.botAddress?.toLowerCase();
  if (!cfgAddress?.startsWith('0x')) return { ok: false, reason: 'no_wallet' };
  const botAddress = cfgAddress as `0x${string}`;

  // Pre-flight: does the bot already hold a live matching entry?
  let entry: BotQueueEntry | null = null;
  try {
    entry = await readQueueEntry(deps, botAddress);
  } catch (err) {
    logger.error('bot:entry_preflight_failed', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: 'preflight_failed' };
  }

  // Liveness authority is the CONTRACT (isReadyFor uses block.timestamp —
  // R2 M1 fix, enterprise-review #1752): comparing the entry TTL against the
  // worker's wall clock gated idempotency on client/worker clock skew — a
  // lagging clock read an expired entry as live (announcing a pairing the
  // human commit would revert NotReady(bot)) and a leading one refused a
  // healthy pairing. isReadyFor(bot, tierId, gameType) answers the exact
  // question the createDuelFromQueue guard will ask, on chain time.
  let ready: boolean;
  try {
    ready =
      entry !== null &&
      (await deps.publicClient.readContract({
        address: deps.config.vaultAddress,
        abi: vaultQueueAbi,
        functionName: 'isReadyFor',
        args: [botAddress, tierId, gameType],
      })) === true;
  } catch (err) {
    logger.error('bot:entry_readiness_failed', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: 'preflight_failed' };
  }
  if (ready) {
    // The contract itself confirms a live matching entry — idempotent pass.
    return { ok: true };
  }
  if (entry !== null) {
    // An existing entry that is NOT ready for this pairing splits two cases:
    // - SAME (tier, game): a stale/consumed entry — the vault settles it on
    //   re-enter (botEnterQueue's _settleEntry path), so re-signing is safe;
    //   this is the normal re-entry after a deadline expiry.
    // - DIFFERENT (tier, game): R3 polish (enterprise-review #1752) — the
    //   entry may be LIVE (signing would revert AlreadyQueued) or merely
    //   EXPIRED-and-unsettled (the vault settles it inside our re-enter and
    //   the new pairing escrows cleanly). We cannot tell from this side
    //   without a second round-trip, so we attempt the sign and let the
    //   contract decide: the AlreadyQueued catch re-reads on-chain state and
    //   fails closed if the entry is live for another pairing. Never announce
    //   a pairing the bot cannot settle — that is the catch's job.
  }

  // Gas gate before signing (RON for gas is separate from the USDC stake).
  const gasBalance = await deps.publicClient.getBalance({ address: botAddress });
  if (gasBalance < MIN_BOT_GAS_WEI) {
    logger.error('bot:insufficient_gas', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      ronBalance: formatEther(gasBalance),
      required: formatEther(MIN_BOT_GAS_WEI),
    });
    return { ok: false, reason: 'insufficient_gas' };
  }

  const botWallet =
    deps.walletClient ??
    getBotWalletClient(deps.config as Parameters<typeof getBotWalletClient>[0]);
  if (!botWallet) {
    logger.error('bot:enter_queue:no_private_key', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      note: 'BOT_PRIVATE_KEY not set — bot cannot escrow its stake.',
    });
    return { ok: false, reason: 'no_wallet' };
  }

  try {
    const { request } = await deps.publicClient.simulateContract({
      address: deps.config.vaultAddress,
      abi: vaultQueueAbi,
      functionName: 'enterQueue',
      args: [gameType, tierId],
      account: botWallet.account,
    });

    const txHash = await botWallet.client.writeContract(
      request as Parameters<WalletClient['writeContract']>[0],
    );

    logger.info('bot:enter_queue:tx_sent', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      amount: tierEntryAmount.toString(),
      txHash,
    });

    const receipt = await deps.publicClient.waitForTransactionReceipt({
      hash: txHash,
      timeout: 30_000,
    });

    if (receipt.status !== 'success') {
      logger.error('bot:enter_queue:reverted', {
        action: 'bot_enter_queue',
        tierId,
        gameType,
        txHash,
        status: receipt.status,
      });
      return { ok: false, reason: 'tx_failed' };
    }

    logger.info('bot:enter_queue:confirmed', {
      action: 'bot_enter_queue_confirmed',
      tierId,
      gameType,
      amount: tierEntryAmount.toString(),
      txHash,
      blockNumber: receipt.blockNumber.toString(),
      gasUsed: receipt.gasUsed.toString(),
    });
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('AlreadyQueued')) {
      // AlreadyQueued: the bot holds a LIVE entry — but for WHICH pairing?
      // The preflight snapshot cannot answer this: a concurrent worker may
      // have committed a different (tier, game) between our read and our tx.
      // Re-read the CURRENT on-chain state and match the FULL pairing key.
      // Announcing a pairing whose live entry is for another game/tier is
      // exactly the NotReady(bot) revert this module exists to prevent.
      try {
        const current = await readQueueEntry(deps, botAddress);
        if (
          current &&
          current.expiresAt > BigInt(Math.floor(Date.now() / 1000)) &&
          current.tier === tierId &&
          current.gameType === gameType
        ) {
          logger.info('bot:enter_queue:already_queued_idempotent', {
            action: 'bot_enter_queue',
            tierId,
            gameType,
          });
          return { ok: true };
        }
        logger.error('bot:enter_queue:already_queued_other_pairing', {
          action: 'bot_enter_queue',
          tierId,
          gameType,
          entryTier: current?.tier,
          entryGameType: current?.gameType,
        });
        return { ok: false, reason: 'preflight_failed' };
      } catch (recheckErr) {
        // The re-read itself failed: fail closed — never announce on an
        // unverifiable commitment.
        logger.error('bot:enter_queue:recheck_failed', {
          action: 'bot_enter_queue',
          tierId,
          gameType,
          error: recheckErr instanceof Error ? recheckErr.message : String(recheckErr),
        });
        return { ok: false, reason: 'preflight_failed' };
      }
    }
    logger.error('bot:enter_queue:failed', {
      action: 'bot_enter_queue',
      tierId,
      gameType,
      error: message,
      cause: err instanceof Error && err.cause ? String(err.cause) : undefined,
    });
    return { ok: false, reason: 'tx_failed' };
  }
}
