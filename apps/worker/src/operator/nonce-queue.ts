/**
 * Sequential nonce queue for operator transactions.
 *
 * Prevents nonce collisions by serializing all operator sends through a queue.
 * On startup, syncs from chain via getTransactionCount('pending').
 * On shutdown, drains pending queue items.
 */

import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import {
  clearInflight,
  persistInflight,
  recoverInflight,
  type InflightEntry,
} from './nonce-persist.js';

const MAX_NONCE_RETRIES = 3;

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

  constructor(
    private readonly publicClient: PublicClient,
    private readonly operatorAddress: `0x${string}`,
    private readonly redis?: Redis,
  ) {}

  /** Sync nonce from chain — MUST be called before any sends */
  async sync(): Promise<void> {
    const count = await this.publicClient.getTransactionCount({
      address: this.operatorAddress,
      blockTag: 'pending',
    });
    this.currentNonce = count;
    logger.info('nonce:synced', { nonce: count, operator: this.operatorAddress });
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

    return new Promise<`0x${string}`>((resolve, reject) => {
      this.queue.push({ id, execute, resolve, reject, retries: 0 });
      this.processNext();
    });
  }

  private async processNext(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;
    this.processing = true;

    const item = this.queue.shift();
    if (!item) {
      this.processing = false;
      return;
    }
    const nonce = this.currentNonce;
    this.inflight++;

    try {
      logger.info('nonce:sending', { id: item.id, nonce });
      const txHash = await item.execute(nonce, item.gasParams);

      // Persist in-flight for crash recovery — before increment nonce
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

      // Only increment nonce AFTER successful broadcast — prevents desync
      // when execute() fails (e.g., duel already resolved during event replay)
      this.currentNonce++;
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
        logger.warn('nonce:stale_retry', { id: item.id, staleNonce: nonce, attempt: item.retries });
        await this.sync().catch(() => {});
        // Re-queue at front for immediate retry with corrected nonce
        this.queue.unshift(item);
      } else {
        logger.error('nonce:failed', { id: item.id, nonce, error: error.message });
        // Re-sync on other nonce-related errors too
        if (error.message.includes('nonce') || error.message.includes('replacement')) {
          await this.sync().catch(() => {});
        }
        item.reject(error);
      }
    } finally {
      this.inflight--;
      this.processing = false;
      // Process next item in the queue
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

    while ((this.inflight > 0 || this.queue.length > 0) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 200));
    }

    // Reject remaining queued items
    for (const item of this.queue) {
      item.reject(new Error('NonceQueue drained — transaction not sent'));
    }
    this.queue = [];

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
}
