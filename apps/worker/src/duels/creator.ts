/**
 * Duel creation — operator sends createDuel() transaction on-chain.
 *
 * Uses the NonceQueue to serialize transactions and prevent nonce collisions.
 * VRF payment is sent via msg.value (Ronin VRF has no subscription model).
 */

import { type GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { PublicClient, TransactionReceipt, WalletClient } from 'viem';
import { parseAbi } from 'viem';
import type { Config } from '../config.js';
import { FundAction } from '../events/fund-action.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import {
  type AnnounceFallbackResult,
  announceFallback,
  cancelDuel,
  type EmergencyCancelResult,
  type ExecuteFallbackResult,
  emergencyCancel,
  executeFallback,
  requestDrawSeed,
  resolveDrawSeed,
  resolveSkillDuel,
} from './duel-operator.js';
import { SkillGameTypeCache } from './skill-classification.js';
import { SKILL_GAME_TYPE_ABI } from './skill-game-type-abi.js';
import { estimateVrfFee } from './vrf-fee-estimator.js';
import {
  VrfFulfillRevertedError,
  warnOnRandomnessFailed,
  warnOnStuckRefunds,
} from './vrf-fulfill-observability.js';

export { VrfFulfillRevertedError } from './vrf-fulfill-observability.js';
export type { AnnounceFallbackResult, EmergencyCancelResult, ExecuteFallbackResult };

/** Check if a game type is a skill game (no VRF needed). */
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);
function isSkillGame(gameType: GameType): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

export class DuelCreator {
  // @security VRF fulfillment lock — serializes the entire createDuel + waitReceipt +
  // fulfillPendingVrf sequence on testnet. Without this, consecutive duels (~30s apart)
  // can interleave their VRF pending requests, causing fulfillPending() reverts.
  // Production VRF (Ronin Coordinator) fulfills asynchronously — no lock needed.
  private vrfLock: Promise<void> = Promise.resolve();

  /**
   * createDuel txHashes already fulfilled by this instance — at-most-once
   * guard for fulfillPending() (the saga recovery composition fires after
   * the happy path already fulfilled). NonceQueue is the real serializer;
   * this Set kills the redundant enqueue.
   */
  private fulfilledTxHashes = new Set<string>();

  constructor(
    private readonly walletClient: WalletClient,
    private readonly publicClient: PublicClient,
    private readonly nonceQueue: NonceQueue,
    private readonly cfg: Config,
    skillTypes?: Pick<SkillGameTypeCache, 'resolve'>,
  ) {
    // Built in the body: field initialisers run before the constructor's parameter
    // properties exist, so `this.publicClient` would still be undefined.
    //
    // With nothing injected the creator keeps its previous behaviour, the local list
    // with no chain call, so existing fixtures are unaffected. The bootstrap injects
    // the chain-backed cache; that is what makes the worker agree with the contract.
    this.skillTypes =
      skillTypes ??
      new SkillGameTypeCache(
        {
          isSkillGameType: async (gameType) => isSkillGame(gameType as GameType),
        },
        5 * 60_000,
        Date.now,
        (gameType) => isSkillGame(gameType as GameType),
      );
  }

  /** Skill or chance for a game type the creator is about to open a duel for. */
  private readonly skillTypes: Pick<SkillGameTypeCache, 'resolve'>;

  /** Resolve one game type, recording nothing: callers log the decision themselves. */
  private async skillDuel(gameType: GameType): Promise<boolean> {
    return (await this.skillTypes.resolve(gameType)).isSkill;
  }

  /** Operator account — throws if walletClient has no account configured. */
  private get account() {
    const acct = this.walletClient.account;
    if (!acct) throw new Error('DuelCreator: walletClient has no account');
    return acct;
  }

  /** Shared deps object passed to operator helpers in duel-operator.ts. */
  private get operatorDeps() {
    return {
      publicClient: this.publicClient,
      walletClient: this.walletClient,
      nonceQueue: this.nonceQueue,
      cfg: this.cfg,
      account: this.account,
    };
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
    if (await this.skillDuel(gameType)) {
      return this.createDuelInternal(player1, player2, gameType, tierId);
    }

    // @security On testnet, serialize the entire create + receipt + fulfillPending
    // sequence to prevent VRF pending request interleaving between consecutive duels.
    if (this.cfg.testnetVrfAddress && this.cfg.vrfAutoFulfillQa) {
      const release = await this.acquireVrfLock();
      try {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.debug('vrf:lock_acquired', { action: 'vrf_lock', player1, player2 });
        return await this.createDuelInternal(player1, player2, gameType, tierId);
      } finally {
        release();
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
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
    const vrfFee = (await this.skillDuel(gameType))
      ? 0n
      : await estimateVrfFee(this.publicClient, this.cfg);

    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('duel:creating', {
      action: FundAction.duel_creation,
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

      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('duel:tx_sent', {
        action: FundAction.duel_creation,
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
      // Stryker disable next-line UnaryOperator: placeholder sentinel — real nonce assigned inside NonceQueue
      nonce: -1,
      hash: txHash,
      durationMs: Date.now() - startTime,
      success: true,
    });

    // On testnet, the VRF coordinator stores pending requests instead of
    // fulfilling synchronously (to avoid reentrancy with nonReentrant on createDuel).
    // We must call fulfillPending() in a separate tx to trigger the VRF callback.
    if (
      this.cfg.testnetVrfAddress &&
      this.cfg.vrfAutoFulfillQa &&
      !(await this.skillDuel(gameType))
    ) {
      try {
        await this.publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
        // Wait for block propagation — fulfillPending needs the pending request visible.
        await new Promise((r) => setTimeout(r, 3_000));
        await this.fulfillPendingVrfLocked(txHash);
      } catch (err) {
        throw new DuelTxHashError(txHash, { cause: err });
      }
    }

    return txHash;
  }

  /**
   * Recovery path: fulfill a pending VRF request from the saga receipt-success handler.
   * Acquires the VRF lock to serialize with the happy path, waits for receipt + propagation,
   * then delegates to fulfillPendingVrfLocked. No-op when testnet config is inactive.
   */
  public async fulfillPendingVrf(txHash: `0x${string}`): Promise<void> {
    if (!this.cfg.testnetVrfAddress || !this.cfg.vrfAutoFulfillQa) return;

    const release = await this.acquireVrfLock();
    try {
      await this.publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30_000 });
      await new Promise((r) => setTimeout(r, 3_000));
      await this.fulfillPendingVrfLocked(txHash);
    } finally {
      release();
    }
  }

  /**
   * Call fulfillPending() on the TestnetVRFCoordinator via the NonceQueue
   * to avoid nonce collisions with concurrent createDuel calls.
   */
  private async fulfillPendingVrfLocked(createDuelTxHash: `0x${string}`): Promise<void> {
    // @security At-most-once per createDuel txHash: the happy path already
    // fulfilled inside createDuelInternal, and the saga recovery composition
    // fires after the saga's receipt-success step — a second fulfillPending()
    // for the same request is always redundant (wasted nonce + gas). The Set
    // is per-worker-lifetime (bounded by deploys/restarts); contract + vault
    // are idempotent, so a post-restart duplicate is a no-op, never a double pay.
    if (this.fulfilledTxHashes.has(createDuelTxHash)) {
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.debug('vrf:fulfill_dedup_skip', {
        action: 'vrf_fulfill',
        createDuelTxHash,
      });
      return;
    }

    // Failure semantics (finding R3-retry-trigger-external):
    // - KNOWN revert (receipt status reverted) → ONE internal retry, then a
    //   typed throw so the saga receipt-success path can surface/compensate.
    // - UNKNOWN outcome (submit error or lost receipt) → fail-open with warn;
    //   throwing here would compensate duels that may already be resolved.
    // The reaper (and PR 2's fallback resolution) owns everything else.
    const MAX_FULFILL_ATTEMPTS = 2;
    for (let attempt = 1; attempt <= MAX_FULFILL_ATTEMPTS; attempt++) {
      const attemptKey =
        attempt === 1 ? `fulfillVrf:${createDuelTxHash}` : `fulfillVrf:${createDuelTxHash}:retry`;

      let fulfillHash: `0x${string}`;
      try {
        fulfillHash = await this.nonceQueue.enqueue(attemptKey, async (nonce) => {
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
      } catch (err) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('vrf:fulfill_pending_failed', {
          action: 'vrf_fulfill',
          error: err instanceof Error ? err.message : String(err),
          createDuelTxHash,
        });
        return; // unknown outcome → fail-open
      }

      let receipt: TransactionReceipt;
      try {
        // @security Wait for fulfillPending to be mined — the DuelResolved event
        // is emitted in this tx, so the event listener needs the receipt before
        // it can detect it.
        receipt = await this.publicClient.waitForTransactionReceipt({
          hash: fulfillHash,
          timeout: 30_000,
        });
      } catch (receiptErr) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('vrf:fulfill_pending_receipt_failed', {
          action: 'vrf_fulfill',
          txHash: fulfillHash,
          createDuelTxHash,
          error: receiptErr instanceof Error ? receiptErr.message : String(receiptErr),
        });
        return; // unknown outcome → fail-open
      }

      if (receipt.status !== 'success') {
        // Dedupe-on-success only: a reverted fulfill tx must stay retryable.
        // The contract is idempotent (empty queue = no-op), so a retry after an
        // actually-mined tx only wastes gas — but skipping the retry after a real
        // failure hangs the duel until the reaper refunds it (Saigon 2026-10-10).
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('vrf:fulfill_pending_reverted', {
          action: 'vrf_fulfill',
          txHash: fulfillHash,
          createDuelTxHash,
          attempt,
          status: receipt.status,
        });
        continue; // known revert → next attempt (typed throw after the last one)
      }

      this.fulfilledTxHashes.add(createDuelTxHash);
      warnOnStuckRefunds(fulfillHash, receipt);
      warnOnRandomnessFailed(fulfillHash, receipt);
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('vrf:fulfill_pending_mined', {
        action: 'vrf_fulfill',
        txHash: fulfillHash,
        createDuelTxHash,
        status: receipt.status,
        blockNumber: receipt.blockNumber.toString(),
      });
      return;
    }

    throw new VrfFulfillRevertedError(createDuelTxHash, MAX_FULFILL_ATTEMPTS);
  }

  async resolveSkillDuel(
    duelId: bigint,
    winner: 1 | 2,
    replayHash: `0x${string}`,
  ): Promise<`0x${string}`> {
    return resolveSkillDuel(this.operatorDeps, duelId, winner, replayHash);
  }

  async emergencyCancel(duelId: bigint): Promise<EmergencyCancelResult> {
    return emergencyCancel(this.operatorDeps, duelId);
  }

  async announceFallback(duelId: bigint): Promise<AnnounceFallbackResult> {
    return announceFallback(this.operatorDeps, duelId);
  }

  async executeFallback(duelId: bigint): Promise<ExecuteFallbackResult> {
    return executeFallback(this.operatorDeps, duelId);
  }

  async cancelDuel(duelId: bigint): Promise<`0x${string}`> {
    return cancelDuel(this.operatorDeps, duelId);
  }

  async requestDrawSeed(duelId: bigint, vrfFee: bigint): Promise<`0x${string}`> {
    return requestDrawSeed(this.operatorDeps, duelId, vrfFee);
  }

  async resolveDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<`0x${string}`> {
    return resolveDrawSeed(this.operatorDeps, duelId, replayHash);
  }
}

/**
 * Error thrown when createDuel fails AFTER the on-chain write was submitted
 * (waitForTransactionReceipt / fulfillPendingVrf timeout or revert).
 * Carries the txHash so the saga can perform receipt-check without relying
 * on shared mutable DuelCreator.txHash state.
 */
export class DuelTxHashError extends Error {
  readonly txHash: `0x${string}`;
  constructor(txHash: `0x${string}`, options?: { cause?: unknown }) {
    super('createDuel failed after tx was submitted', options);
    this.name = 'DuelTxHashError';
    this.txHash = txHash;
  }
}
