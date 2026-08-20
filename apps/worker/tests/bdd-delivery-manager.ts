/**
 * TestableDeliveryManager — at-least-once delivery for BDD same-process tests.
 *
 * Replicates the DeliveryManager ack+retry pattern without real timers.
 * Use advanceTime(ms) to simulate time passing.
 *
 * A3: Infrastructure — TestableDeliveryManager
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { logger } from '../src/logger.js';
import type { TestableSessionManager } from './bdd-session-manager.js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface CriticalMessage {
  readonly correlationId: string;
  readonly address: `0x${string}`;
  readonly message: ServerMessage & { correlationId: string };
}

export interface ExhaustedDelivery {
  readonly correlationId: string;
  readonly address: `0x${string}`;
  readonly attempts: number;
  readonly type: string;
}

export interface DeliveryManagerOptions {
  readonly ackTimeoutMs?: number;
  readonly maxRetries?: number;
}

// ── Internal pending record ──────────────────────────────────────────────────

interface PendingRecord {
  readonly address: `0x${string}`;
  readonly message: ServerMessage & { correlationId: string };
  attempts: number;
  dueAt: number;
}

// ── TestableDeliveryManager ─────────────────────────────────────────────────

const DEFAULT_ACK_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RETRIES = 3;

export class TestableDeliveryManager {
  private readonly pending = new Map<string, PendingRecord>();
  private readonly exhausted: ExhaustedDelivery[] = [];
  private readonly ackTimeoutMs: number;
  private readonly maxRetries: number;
  private _now = Date.now();
  private _resetCalled = false;

  constructor(
    private readonly sessionManager: TestableSessionManager,
    options: DeliveryManagerOptions = {},
  ) {
    this.ackTimeoutMs = options.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  }

  /**
   * Send a critical message and track it for ACK-based retry.
   */
  trackCritical(address: `0x${string}`, message: ServerMessage & { correlationId: string }): void {
    if (this.pending.has(message.correlationId)) return;

    this.sessionManager.notifyPlayer(address, message);

    this.pending.set(message.correlationId, {
      address,
      message,
      attempts: 1,
      dueAt: this._now + this.ackTimeoutMs,
    });
  }

  /**
   * Acknowledge a message — remove from pending.
   * Returns true if the correlationId was pending.
   */
  acknowledge(correlationId: string): boolean {
    const delivery = this.pending.get(correlationId);
    if (!delivery) return false;

    this.pending.delete(correlationId);
    return true;
  }

  /**
   * Advance simulated time by ms. Processes all overdue deliveries
   * (re-sends if under maxRetries, else logs exhaustion).
   */
  advanceTime(ms: number): void {
    this._now += ms;
    const toRemove: string[] = [];

    for (const [id, record] of this.pending) {
      if (this._now >= record.dueAt) {
        if (record.attempts >= this.maxRetries) {
          this.exhausted.push({
            correlationId: id,
            address: record.address,
            attempts: record.attempts,
            type: record.message.type,
          });
          logger.error('delivery:exhausted', {
            correlationId: id,
            address: record.address,
            attempts: record.attempts,
            type: record.message.type,
          });
          toRemove.push(id);
        } else {
          // Retry: re-send and schedule next
          record.attempts++;
          this.sessionManager.notifyPlayer(record.address, record.message);
          record.dueAt = this._now + this.ackTimeoutMs;
          logger.debug('delivery:retry', {
            correlationId: id,
            address: record.address,
            attempt: record.attempts,
          });
        }
      }
    }

    for (const id of toRemove) {
      this.pending.delete(id);
    }
  }

  /** Get all pending deliveries. */
  getPendingDeliveries(): CriticalMessage[] {
    return Array.from(this.pending.values()).map((r) => ({
      correlationId: r.message.correlationId,
      address: r.address,
      message: r.message,
    }));
  }

  /** Get all exhausted deliveries. */
  getExhaustedDeliveries(): ExhaustedDelivery[] {
    return [...this.exhausted];
  }

  /** Number of pending deliveries awaiting ACK. */
  get pendingCount(): number {
    return this.pending.size;
  }

  /** Clear all pending deliveries. Alias for shutdown compatibility. */
  clear(): void {
    this.reset();
  }

  /** Reset all state. */
  reset(): void {
    this.pending.clear();
    this.exhausted.length = 0;
  }
}
