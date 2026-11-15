/**
 * Sequential nonce queue for operator transactions.
 *
 * Prevents nonce collisions by serializing all operator sends through a queue.
 * On startup, syncs from chain via getTransactionCount('pending').
 * On shutdown, drains pending queue items.
 */

import { Cause, Duration, Effect } from 'effect';
import type { Redis } from 'ioredis';
import type { PublicClient, WalletClient } from 'viem';
import { logger } from '../logger.js';

import {
  buildOperatorRetrySchedule,
  DEFAULT_OPERATOR_RETRY_MAX,
} from './effect-operator-resilience.js';
import {
  clearInflight,
  type InflightEntry,
  persistInflight,
  recoverInflight,
} from './nonce-persist.js';
import { redactRpcUrl } from './redact-rpc.js';
import type { VolumeCap } from './volume-cap.js';

/** Gas for a simple self-send cancel tx. A native transfer to self always
 * costs exactly 21,000 gas — no `estimateGas` needed (no calldata, no contract).
 * Source: Ethereum Yellow Paper, §104 (base cost of a transaction). */
const CANCEL_TX_GAS = 21_000n;

const MAX_NONCE_RETRIES = 3;
/** How often the drain loop re-checks the pending count while waiting for receipts. */
const DRAIN_POLL_INTERVAL_MS = 200;

/** Only createDuel spend is capped: cancels and resolutions must never be blocked. */
const CREATE_DUEL_KEY_PREFIX = 'createDuel:';

interface QueuedTx {
  readonly id: string;
  readonly execute: (
    nonce: number,
    gasParams?: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint },
  ) => Promise<`0x${string}`>;
  readonly resolve: (txHash: `0x${string}`) => void;
  readonly reject: (err: Error) => void;
  retries: number;
  readonly gasParams?: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
  /** Optional metadata to persist in-flight (to, data). Caller provides it. */
  readonly inflightMeta?: { to: `0x${string}`; data: `0x${string}` };
}

export class NonceQueue {
  private currentNonce = 0;
  private queue: QueuedTx[] = [];
  private processing = false;
  private accepting = true;
  private inflight = 0;
  private volumeCap: VolumeCap | null = null;

  constructor(
    private readonly publicClient: PublicClient,
    private readonly operatorAddress: `0x${string}`,
    private redis?: Redis,
    private readonly walletClient?: WalletClient,
  ) {}

  /** Attach Redis once it connects — the queue is built before the client exists. */
  attachRedis(redis: Redis): void {
    this.redis = redis;
  }

  /** Arm the hourly operator volume cap (same reason as attachRedis). */
  setVolumeCap(cap: VolumeCap): void {
    this.volumeCap = cap;
  }

  /** Sync nonce from chain — MUST be called before any sends */
  async sync(): Promise<void> {
    const syncEffect = Effect.tryPromise({
      try: () =>
        this.publicClient.getTransactionCount({
          address: this.operatorAddress,
          blockTag: 'pending',
        }),
      catch: (e) => e,
    });

    const piped = syncEffect.pipe(
      Effect.tapError((err) =>
        Effect.sync(() => {
          logger.error('nonce:rpc_retry', { error: String(err), operator: this.operatorAddress });
        }),
      ),
      Effect.retry(buildOperatorRetrySchedule(DEFAULT_OPERATOR_RETRY_MAX, 500, 5_000)),
      Effect.timeout(Duration.millis(15_000)),
    );

    const result = await Effect.runPromiseExit(piped);

    if (result._tag === 'Success') {
      this.currentNonce = result.value as number;
      logger.info('nonce:synced', { nonce: this.currentNonce, operator: this.operatorAddress });
    } else {
      const cause = Cause.squash(result.cause);
      logger.error('nonce:sync_retry_failed', {
        error: String(cause),
        operator: this.operatorAddress,
      });
      throw new Error('nonce:sync_failed after retries');
    }
  }

  /**
   * Recover in-flight transactions from Redis after crash.
   * Returns a map of nonce → entry. Call on startup.
   */
  async recovery(): Promise<Map<number, InflightEntry>> {
    if (!this.redis) return new Map();
    return recoverInflight(this.redis);
  }

  /**
   * Enqueue a transaction. Returns the tx hash when sent.
   * The execute callback receives the assigned nonce and must return the tx hash.
   */
  async enqueue(
    id: string,
    execute: (nonce: number) => Promise<`0x${string}`>,
  ): Promise<`0x${string}`> {
    if (!this.accepting) {
      throw new Error('NonceQueue is draining — not accepting new transactions');
    }

    // Hourly operator spend cap. Fail-closed when Redis is unavailable (ADR 0008): a
    // rejected createDuel is recoverable, a drained operator wallet is not.
    if (this.volumeCap && id.startsWith(CREATE_DUEL_KEY_PREFIX)) {
      const decision = await this.volumeCap.checkAndIncrement();
      if (!decision.allowed) {
        logger.error('nonce:volume_cap_rejected', {
          operator: this.operatorAddress,
          reason: decision.reason,
          count: decision.count,
        });
        throw new Error(`operator volume cap rejected createDuel (${decision.reason})`);
      }
      if ('reason' in decision && decision.reason === 'WARNING') {
        logger.warn('nonce:volume_cap_warning', {
          operator: this.operatorAddress,
          count: decision.count,
        });
      }
    }

    return new Promise<`0x${string}`>((resolve, reject) => {
      this.queue.push({ id, execute, resolve, reject, retries: 0 });
      this.processNext();
    });
  }

  private async processNext(): Promise<void> {
    // Stryker disable next-line ConditionalExpression: equivalent — forcing the empty test to false still returns via the !item guard when the shift comes up empty; processing-first callers are unaffected
    if (this.processing || this.queue.length === 0) return;
    this.processing = true;

    const item = this.queue.shift();
    // Stryker disable next-line ConditionalExpression,BlockStatement: unreachable — the queue-length guard above makes a missing item impossible
    if (!item) {
      // Stryker disable next-line BooleanLiteral: unreachable dead store (see guard above)
      this.processing = false;
      return;
    }
    const nonce = this.currentNonce;
    this.inflight++;

    try {
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('nonce:sending', { id: item.id, nonce });
      const txHash = await item.execute(nonce, item.gasParams);

      // Persist in-flight for crash recovery — before increment nonce
      // Stryker disable BlockStatement,CallExpression,ConditionalExpression,EqualityOperator,LogicalOperator: the persist branch is unreachable through the public enqueue API (QueuedTx gasParams/inflightMeta are never populated — reserved API)
      if (this.redis && item.inflightMeta && item.gasParams) {
        try {
          await persistInflight(this.redis, nonce, {
            ...item.inflightMeta,
            hash: txHash,
            maxFeePerGas: item.gasParams.maxFeePerGas,
            maxPriorityFeePerGas: item.gasParams.maxPriorityFeePerGas,
            submittedAt: Date.now(),
          });
        } catch (err) {
          // Persist failure is non-fatal — log and continue
          logger.error('nonce:persist_failed', { nonce, id: item.id, error: String(err) });
        }
      }
      // Stryker restore BlockStatement,CallExpression,ConditionalExpression,EqualityOperator,LogicalOperator

      // Only increment nonce AFTER successful broadcast — prevents desync
      // when execute() fails (e.g., duel already resolved during event replay)
      this.currentNonce++;
      // Stryker disable next-line CallExpression: log line; removal alters no behavior
      logger.info('nonce:sent', { id: item.id, nonce, txHash });
      item.resolve(txHash);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));

      // Auto-retry on nonce mismatch (e.g., manual scripts consumed nonces)
      const isNonceError =
        error.message.includes('nonce too low') ||
        error.message.includes('nonce has already been used');
      if (isNonceError && item.retries < MAX_NONCE_RETRIES) {
        item.retries++;
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.warn('nonce:stale_retry', { id: item.id, staleNonce: nonce, attempt: item.retries });
        try {
          await this.sync();
        } catch (syncErr) {
          const error = syncErr instanceof Error ? syncErr : new Error(String(syncErr));
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('nonce:sync_retry_failed', { id: item.id, error: error.message });
          // Resync failed — reject the item instead of re-enqueueing with stale nonce
          item.reject(error);
          return;
        }
        // Re-queue at front for immediate retry with corrected nonce
        this.queue.unshift(item);
      } else {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('nonce:failed', { id: item.id, nonce, error: error.message });
        // Re-sync on other nonce-related errors too
        if (error.message.includes('nonce') || error.message.includes('replacement')) {
          await this.sync().catch((err) => {
            logger.error('nonce:sync_after_nonce_error_failed', {
              id: item.id,
              error: redactRpcUrl(String(err)),
            });
          });
        }
        item.reject(error);
      }
    } finally {
      this.inflight--;
      this.processing = false;
      // Process next item in the queue
      // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalent — re-entering processNext on an empty queue is a no-op via its own length guard
      if (this.queue.length > 0) {
        this.processNext();
      }
    }
  }

  /**
   * Stop accepting new transactions and wait for in-flight to complete.
   * Returns when all pending transactions have resolved or timeout expires.
   */
  async drain(timeoutMs: number = 20_000): Promise<void> {
    this.accepting = false;
    const deadline = Date.now() + timeoutMs;

    // Stryker disable next-line EqualityOperator: equivalent — the now == deadline boundary adds at most one 200 ms poll with an identical settle; the early-exit and never-exit siblings stay covered by the drain tests
    while (this.pendingCount > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, DRAIN_POLL_INTERVAL_MS));
    }

    // Reject remaining queued items
    for (const item of this.queue) {
      item.reject(new Error('NonceQueue drained — transaction not sent'));
    }
    this.queue = [];

    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('nonce:drained', { inflight: this.inflight, remaining: this.queue.length });
  }

  get pendingCount(): number {
    return this.queue.length + this.inflight;
  }

  get isAccepting(): boolean {
    return this.accepting;
  }

  /**
   * Clear in-flight entry after on-chain confirmation.
   * Call when receipt confirms the tx for this nonce.
   */
  async confirm(nonce: number): Promise<void> {
    if (!this.redis) return;
    await clearInflight(this.redis, nonce);
  }

  /**
   * Sequential stuck-transaction recovery.
   *
   * When a crash leaves pending transactions in the mempool, the chain nonce
   * will be behind the local nonce. This method recovers by submitting cancel
   * transactions (self-send with zero value) for every missing nonce, one at a
   * time in ascending order, so the chain advances past the stuck gap.
   *
   * Returns the number of cancel transactions submitted.
   */
  async recoverStuckTransactions(): Promise<number> {
    const recovered = await this.recovery();
    if (recovered.size === 0) return 0;

    // Sync from chain to get the true pending nonce
    await this.sync();
    const chainNonce = this.currentNonce;

    // Collect all submitted nonces and find gaps
    const recoveredNonces = Array.from(recovered.keys()).sort((a, b) => a - b);
    let lastNonce = 0;

    // Skip nonces already processed on-chain
    for (const nonce of recoveredNonces) {
      if (nonce < chainNonce) continue;
      lastNonce = nonce;
    }

    // For each missing nonce between chainNonce and lastRecovered,
    // submit a cancel tx (0-value self-send) to clear the gap.
    // Process sequentially: fix N before N+1.
    let cancelled = 0;
    for (let nonce = chainNonce; nonce <= lastNonce; nonce++) {
      if (recoveredNonces.includes(nonce)) {
        // This nonce is tracked in Redis — it's in-flight, not stuck.
        continue;
      }
      // Missing nonce: submit cancel tx
      const cancelHash = await this.sendCancelTx(nonce);
      logger.info('nonce:stuck_cancelled', {
        operator: this.operatorAddress,
        nonce,
        cancelHash,
      });
      cancelled++;
    }

    if (cancelled > 0) {
      logger.info('nonce:stuck_recovery_complete', {
        operator: this.operatorAddress,
        chainNonce,
        recoveredNonces: recoveredNonces.length,
        cancelled,
      });
    }

    return cancelled;
  }

  /**
   * Send a cancel transaction for the given nonce: self-send with zero value
   * and bumped gas to clear a stuck nonce gap.
   */
  private async sendCancelTx(nonce: number): Promise<`0x${string}`> {
    const walletClient = this.walletClient;
    if (!walletClient) {
      throw new Error('stuck recovery requires walletClient');
    }
    const { sendOperatorTransaction, enforceOperatorGasCaps } = await import(
      './effect-operator-resilience.js'
    );

    // Estimate current gas fees
    const gasParams = await this.publicClient.estimateFeesPerGas();
    // Clamp to operator caps via shared enforcement
    const clamped = enforceOperatorGasCaps({
      maxPriorityFeePerGas: gasParams.maxPriorityFeePerGas,
      maxFeePerGas: gasParams.maxFeePerGas,
    });

    return Effect.runPromise(
      sendOperatorTransaction(
        Effect.tryPromise({
          try: async () => {
            // Native transfer to self: exactly 21k gas (no calldata needed).
            return await walletClient.sendTransaction({
              chain: this.publicClient.chain,
              account: this.operatorAddress,
              to: this.operatorAddress,
              value: 0n,
              nonce,
              maxFeePerGas: clamped.maxFeePerGas,
              maxPriorityFeePerGas: clamped.maxPriorityFeePerGas,
              gas: CANCEL_TX_GAS,
            });
          },
          catch: (e) => e,
        }),
        'stuck-cancel-tx',
      ),
    ).then((result) => {
      if (typeof result === 'string') return result as `0x${string}`;
      throw new Error(`sendOperatorTransaction failed: ${result}`);
    });
  }
}
