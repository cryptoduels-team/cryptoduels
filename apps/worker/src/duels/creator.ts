/**
 * Duel creation — operator sends createDuel() transaction on-chain.
 *
 * Uses the NonceQueue to serialize transactions and prevent nonce collisions.
 * VRF payment is sent via msg.value (Ronin VRF has no subscription model).
 */

import { type GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import type { PublicClient, WalletClient } from 'viem';
import { parseAbi, parseEther } from 'viem';
import type { Config } from '../config.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

/**
 * VRF fee estimation — queries the VRF Coordinator on-chain.
 *
 * Gas price formula mirrors the Vault V4 contract (see `vault-v4-emergency-timeout`
 * and `vault-v7-vrf-coordinator-fix` engram entries):
 *   `gasPriceToFulfill = block.baseFeePerGas + vault.vrfGasPriceOffset()`
 *
 * The offset is admin-tunable storage in the vault (default 30 gwei, bounds
 * `[1, 500]` gwei). We read it at every estimation so a tuning round-trips
 * without redeploying the worker. The legacy `basefee*2 + 20 gwei` formula
 * shipped here pre-V2 underestimated by ~29% on L2 (basefee ≈ 1 gwei): with
 * a 50 gwei offset it would compute 22 gwei vs the vault's 51 gwei,
 * potentially making the buffer drop below 1× and dropping callbacks.
 */
const VRF_CALLBACK_GAS_LIMIT = 500_000n;
const VRF_FEE_BUFFER_BPS = 15_000n; // 150% (1.5x) — generous buffer, refund handles the rest
const VRF_FEE_FALLBACK = parseEther('0.5'); // Conservative fallback if estimation fails
const L2_BASE_FEE_FALLBACK = 1_000_000_000n; // 1 gwei — Ronin L2 post-OP-Stack default basefee

const vrfCoordinatorAbi = parseAbi([
  'function estimateRequestRandomFee(uint256 callbackGasLimit, uint256 gasPrice) view returns (uint256)',
]);
const vaultVrfOffsetAbi = parseAbi([
  'function vrfGasPriceOffset() view returns (uint256)',
]);

/** Check if a game type is a skill game (no VRF needed). */
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);
function isSkillGame(gameType: GameType): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

/** Discriminated result from emergencyCancel — avoids '0x' sentinel ambiguity. */
export type EmergencyCancelResult =
  | { status: 'sent'; txHash: string }
  | { status: 'already_handled' }
  | { status: 'too_early' };

export class DuelCreator {
  // @security VRF fulfillment lock — serializes the entire createDuel + waitReceipt +
  // fulfillPendingVrf sequence on testnet. Without this, consecutive duels (~30s apart)
  // can interleave their VRF pending requests, causing fulfillPending() reverts.
  // Production VRF (Ronin Coordinator) fulfills asynchronously — no lock needed.
  private vrfLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly walletClient: WalletClient,
    private readonly publicClient: PublicClient,
    private readonly nonceQueue: NonceQueue,
    private readonly cfg: Config,
  ) {}

  /** Operator account — throws if walletClient has no account configured. */
  private get account() {
    const acct = this.walletClient.account;
    if (!acct) throw new Error('DuelCreator: walletClient has no account');
    return acct;
  }

  /**
   * Create a duel on-chain via operator wallet.
   *
   * @param player1 - First player address (lowercase)
   * @param player2 - Second player address (lowercase)
   * @param gameType - Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower)
   * @param tierId - Tier ID (1-6)
   * @returns Transaction hash
   */
  /**
   * Estimate VRF fee from the coordinator. Falls back to a conservative
   * fixed amount if the on-chain estimation fails.
   */
  private async estimateVrfFee(): Promise<bigint> {
    try {
      const block = await this.publicClient.getBlock();
      const baseFee = block.baseFeePerGas ?? L2_BASE_FEE_FALLBACK;
      // Read the admin-tunable VRF offset stored in the vault. Source of truth
      // mirrors the contract; this prevents the worker from drifting if the
      // admin retunes via setVrfGasPriceOffset without redeploying us.
      const vrfGasPriceOffset = await this.publicClient.readContract({
        address: this.cfg.vaultAddress,
        abi: vaultVrfOffsetAbi,
        functionName: 'vrfGasPriceOffset',
      });
      const gasPrice = baseFee + vrfGasPriceOffset;

      const estimatedFee = await this.publicClient.readContract({
        address: this.cfg.vrfAddress,
        abi: vrfCoordinatorAbi,
        functionName: 'estimateRequestRandomFee',
        args: [VRF_CALLBACK_GAS_LIMIT, gasPrice],
      });

      // Add buffer: fee * 150% / 100%
      const bufferedFee = (estimatedFee * VRF_FEE_BUFFER_BPS) / 10_000n;

      logger.debug('vrf:fee_estimated', {
        action: 'vrf_fee',
        estimated: estimatedFee.toString(),
        buffered: bufferedFee.toString(),
        baseFee: baseFee.toString(),
        vrfGasPriceOffset: vrfGasPriceOffset.toString(),
        gasPrice: gasPrice.toString(),
      });

      return bufferedFee;
    } catch (err) {
      logger.warn('vrf:fee_estimation_failed', {
        action: 'vrf_fee',
        error: err instanceof Error ? err.message : String(err),
        fallback: VRF_FEE_FALLBACK.toString(),
      });
      return VRF_FEE_FALLBACK;
    }
  }

  /**
   * Acquire the VRF lock. Returns a release function.
   * Callers queue behind the current holder via promise chaining.
   */
  private acquireVrfLock(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.vrfLock;
    this.vrfLock = next;
    return prev.then(() => release);
  }

  async createDuel(
    player1: `0x${string}`,
    player2: `0x${string}`,
    gameType: GameType,
    tierId: number,
  ): Promise<`0x${string}`> {
    // Skill games skip VRF entirely — no lock, no fee, no fulfillPending.
    // The contract sets vrfRequestHash = bytes32(0) for skill game types.
    if (isSkillGame(gameType)) {
      return this.createDuelInternal(player1, player2, gameType, tierId);
    }

    // @security On testnet, serialize the entire create + receipt + fulfillPending
    // sequence to prevent VRF pending request interleaving between consecutive duels.
    if (this.cfg.testnetVrfAddress) {
      const release = await this.acquireVrfLock();
      try {
        logger.debug('vrf:lock_acquired', { action: 'vrf_lock', player1, player2 });
        return await this.createDuelInternal(player1, player2, gameType, tierId);
      } finally {
        release();
        logger.debug('vrf:lock_released', { action: 'vrf_lock', player1, player2 });
      }
    }

    return this.createDuelInternal(player1, player2, gameType, tierId);
  }

  private async createDuelInternal(
    player1: `0x${string}`,
    player2: `0x${string}`,
    gameType: GameType,
    tierId: number,
  ): Promise<`0x${string}`> {
    const duelKey = `createDuel:${player1}:${player2}:${Date.now()}`;
    const startTime = Date.now();

    // Skill games skip VRF — no fee needed (contract skips VRF request)
    const vrfFee = isSkillGame(gameType) ? 0n : await this.estimateVrfFee();

    logger.info('duel:creating', {
      action: 'duel_creation',
      player1,
      player2,
      gameType,
      tierId,
      vrfFee: vrfFee.toString(),
    });

    const txHash = await this.nonceQueue.enqueue(duelKey, async (nonce) => {
      // Simulate first to catch reverts without wasting gas
      const { request } = await this.publicClient.simulateContract({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'createDuel',
        args: [player1, player2, gameType, tierId],
        value: vrfFee,
        account: this.account,
        nonce,
      });

      const hash = await this.walletClient.writeContract(request);

      logger.info('duel:tx_sent', {
        action: 'duel_creation',
        txHash: hash,
        player1,
        player2,
        gameType,
        tierId,
        nonce,
      });

      return hash;
    });

    // Wide event log — one canonical line for the entire operator tx lifecycle
    wideLogger.operatorTx({
      txId: duelKey,
      action: 'createDuel',
      nonce: -1, // actual nonce assigned inside NonceQueue
      hash: txHash,
      durationMs: Date.now() - startTime,
      success: true,
    });

    // On testnet, the VRF coordinator stores pending requests instead of
    // fulfilling synchronously (to avoid reentrancy with nonReentrant on createDuel).
    // We must call fulfillPending() in a separate tx to trigger the VRF callback.
    // IMPORTANT: wait for createDuel confirmation first — fulfillPending needs the
    // pending request to exist on-chain, which only happens after the block is mined.
    // Skill games skip VRF entirely — no fulfillPending needed.
    if (this.cfg.testnetVrfAddress && !isSkillGame(gameType)) {
      await this.publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
      // Wait for block propagation — fulfillPending needs the pending request
      // to be visible on the RPC node. Without this delay, consecutive duels
      // fail because fulfillPending sees stale state (the new pending request
      // from createDuel hasn't propagated yet).
      await new Promise((r) => setTimeout(r, 3_000));
      await this.fulfillPendingVrf(txHash);
    }

    return txHash;
  }

  /**
   * Call fulfillPending() on the TestnetVRFCoordinator via the NonceQueue
   * to avoid nonce collisions with concurrent createDuel calls.
   */
  private async fulfillPendingVrf(createDuelTxHash: `0x${string}`): Promise<void> {
    const fulfillKey = `fulfillVrf:${createDuelTxHash}`;

    try {
      const fulfillHash = await this.nonceQueue.enqueue(fulfillKey, async (nonce) => {
        // Simulate first to catch reverts before wasting gas/nonce
        const { request } = await this.publicClient.simulateContract({
          address: this.cfg.testnetVrfAddress as `0x${string}`,
          abi: parseAbi(['function fulfillPending() external']),
          functionName: 'fulfillPending',
          account: this.account,
          nonce,
        });
        const hash = await this.walletClient.writeContract(request);
        return hash;
      });

      // @security Wait for fulfillPending to be mined — the DuelResolved event
      // is emitted in this tx, so the event listener needs the receipt before
      // it can detect it. Do NOT throw on revert; vrf-timeout.ts handles stuck VRFs.
      try {
        const receipt = await this.publicClient.waitForTransactionReceipt({
          hash: fulfillHash,
          timeout: 30_000,
        });
        logger.info('vrf:fulfill_pending_mined', {
          action: 'vrf_fulfill',
          txHash: fulfillHash,
          createDuelTxHash,
          status: receipt.status,
          blockNumber: receipt.blockNumber.toString(),
        });
      } catch (receiptErr) {
        // Non-fatal: tx may have reverted or timed out waiting for receipt.
        // The vrf-timeout monitor will handle stuck VRFs separately.
        logger.warn('vrf:fulfill_pending_receipt_failed', {
          action: 'vrf_fulfill',
          txHash: fulfillHash,
          createDuelTxHash,
          error: receiptErr instanceof Error ? receiptErr.message : String(receiptErr),
        });
      }
    } catch (err) {
      logger.error('vrf:fulfill_pending_failed', {
        action: 'vrf_fulfill',
        error: err instanceof Error ? err.message : String(err),
        createDuelTxHash,
      });
    }
  }

  /**
   * Resolve a skill game duel on-chain with a winner.
   *
   * @param duelId - On-chain duel ID
   * @param winner - 1 for player1 (white), 2 for player2 (black)
   * @param replayHash - keccak256 hash of the replay log for verification
   * @returns Transaction hash
   */
  async resolveSkillDuel(
    duelId: bigint,
    winner: 1 | 2,
    replayHash: `0x${string}`,
  ): Promise<`0x${string}`> {
    const key = `resolveSkillDuel:${duelId.toString()}`;
    const startTime = Date.now();

    try {
      const txHash = await this.nonceQueue.enqueue(key, async (nonce) => {
        const { request } = await this.publicClient.simulateContract({
          address: this.cfg.vaultAddress,
          abi: vaultAbi,
          functionName: 'resolveSkillDuel',
          args: [duelId, winner, replayHash],
          account: this.account,
          nonce,
        });
        const hash = await this.walletClient.writeContract(request);
        logger.info('skill:resolve_tx_sent', {
          action: 'skill_resolution',
          txHash: hash,
          duelId: duelId.toString(),
          winner,
          nonce,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'resolveSkillDuel',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return txHash;
    } catch (err) {
      wideLogger.operatorTx({
        txId: key,
        action: 'resolveSkillDuel',
        nonce: -1,
        hash: '0x',
        durationMs: Date.now() - startTime,
        success: false,
      });
      throw err;
    }
  }

  /**
   * Resolve a skill game duel as a draw on-chain.
   *
   * @param duelId - On-chain duel ID
   * @param replayHash - keccak256 hash of the replay log for verification
   * @returns Transaction hash
   */
  async resolveSkillDuelDraw(duelId: bigint, replayHash: `0x${string}`): Promise<`0x${string}`> {
    const key = `resolveSkillDuelDraw:${duelId.toString()}`;
    const startTime = Date.now();

    try {
      const txHash = await this.nonceQueue.enqueue(key, async (nonce) => {
        const { request } = await this.publicClient.simulateContract({
          address: this.cfg.vaultAddress,
          abi: vaultAbi,
          functionName: 'resolveSkillDuelDraw',
          args: [duelId, replayHash],
          account: this.account,
          nonce,
        });
        const hash = await this.walletClient.writeContract(request);
        logger.info('skill:draw_tx_sent', {
          action: 'skill_draw',
          txHash: hash,
          duelId: duelId.toString(),
          nonce,
        });
        return hash;
      });

      wideLogger.operatorTx({
        txId: key,
        action: 'resolveSkillDuelDraw',
        nonce: -1,
        hash: txHash,
        durationMs: Date.now() - startTime,
        success: true,
      });
      return txHash;
    } catch (err) {
      wideLogger.operatorTx({
        txId: key,
        action: 'resolveSkillDuelDraw',
        nonce: -1,
        hash: '0x',
        durationMs: Date.now() - startTime,
        success: false,
      });
      throw err;
    }
  }

  /**
   * Emergency cancel a duel on-chain. Used by the DuelReaper when a duel
   * exceeds the on-chain EMERGENCY_TIMEOUT block threshold.
   *
   * Handles known revert reasons gracefully:
   * - DuelNotActive → duel already resolved/cancelled, log and return empty hash
   * - EmergencyCancelTooEarly → not enough blocks elapsed, log and return empty hash
   *
   * @returns Transaction hash, or '0x' if the duel was already handled
   */
  async emergencyCancel(duelId: bigint): Promise<EmergencyCancelResult> {
    const key = `emergencyCancel:${duelId.toString()}`;
    const startTime = Date.now();
    const maxAttempts = 3;

    /** Revert reasons that will never succeed on retry — stop immediately. */
    const PERMANENT_REVERTS = [
      'DuelNotActive',
      'EmergencyCancelTooEarly',
      'AccessControl',
      'InsufficientFunds',
      'Ownable',
    ];

    const logFailure = () =>
      wideLogger.operatorTx({
        txId: key,
        action: 'emergencyCancel',
        nonce: -1,
        hash: '0x',
        durationMs: Date.now() - startTime,
        success: false,
      });

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const txHash = await this.nonceQueue.enqueue(key, async (nonce) => {
          const { request } = await this.publicClient.simulateContract({
            address: this.cfg.vaultAddress,
            abi: vaultAbi,
            functionName: 'emergencyCancel',
            args: [duelId],
            account: this.account,
            nonce,
          });
          const hash = await this.walletClient.writeContract(request);
          logger.info('duel:emergency_cancel_tx_sent', {
            action: 'emergency_cancel',
            txHash: hash,
            duelId: duelId.toString(),
            nonce,
            attempt,
          });
          return hash;
        });

        wideLogger.operatorTx({
          txId: key,
          action: 'emergencyCancel',
          nonce: -1,
          hash: txHash,
          durationMs: Date.now() - startTime,
          success: true,
        });
        return { status: 'sent', txHash };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        // Discriminated returns for known permanent revert reasons
        if (message.includes('DuelNotActive')) {
          logger.info('duel:emergency_cancel_not_active', {
            action: 'emergency_cancel',
            duelId: duelId.toString(),
            note: 'Duel already resolved or cancelled on-chain',
          });
          return { status: 'already_handled' };
        }
        if (message.includes('EmergencyCancelTooEarly')) {
          logger.info('duel:emergency_cancel_too_early', {
            action: 'emergency_cancel',
            duelId: duelId.toString(),
            note: 'On-chain emergency timeout not yet reached',
          });
          return { status: 'too_early' };
        }

        // Check remaining permanent reverts — no point retrying these
        const isPermanent = PERMANENT_REVERTS.some((r) => message.includes(r));
        if (isPermanent) {
          logger.error('duel:emergency_cancel_permanent_revert', {
            action: 'emergency_cancel',
            duelId: duelId.toString(),
            error: message,
            attempt,
          });
          logFailure();
          throw err;
        }

        // Retry with exponential backoff for transient errors
        if (attempt < maxAttempts) {
          const delayMs = 1000 * 2 ** (attempt - 1); // 1s, 2s
          logger.warn('duel:emergency_cancel_retry', {
            action: 'emergency_cancel',
            duelId: duelId.toString(),
            attempt,
            error: message,
            nextRetryMs: delayMs,
          });
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }

        // All attempts exhausted
        logger.error('duel:emergency_cancel_failed', {
          action: 'emergency_cancel',
          duelId: duelId.toString(),
          attempts: maxAttempts,
          error: message,
        });
        logFailure();
        throw err;
      }
    }

    // Unreachable — loop always returns or throws. TypeScript enforces coverage.
    throw new Error('emergencyCancel: unreachable — retry loop exited without return or throw');
  }

  /**
   * Cancel a duel on-chain. Used when VRF times out or error occurs.
   */
  async cancelDuel(duelId: bigint): Promise<`0x${string}`> {
    const cancelKey = `cancelDuel:${duelId.toString()}`;

    const txHash = await this.nonceQueue.enqueue(cancelKey, async (nonce) => {
      const { request } = await this.publicClient.simulateContract({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        functionName: 'cancelDuel',
        args: [duelId],
        account: this.account,
        nonce,
      });

      const hash = await this.walletClient.writeContract(request);

      logger.info('duel:cancel_tx_sent', {
        action: 'duel_cancellation',
        txHash: hash,
        duelId: duelId.toString(),
        nonce,
      });

      return hash;
    });

    return txHash;
  }
}
