/**
 * Message delivery manager — ensures critical messages reach players.
 *
 * Critical messages (match:found, duel:resolved, duel:cancelled, balance:updated)
 * require client ACK. If no ACK within timeout, the message is retried up to maxRetries.
 *
 * Flow:
 *   1. Server sends critical message with correlationId
 *   2. Client sends { type: 'ack', correlationId }
 *   3. If no ACK within timeout → retry
 *   4. After maxRetries → give up, log failure
 *
 * This provides at-least-once delivery. Client-side dedup by correlationId
 * achieves effectively-once semantics.
 */
import type { AuthenticatedWebSocket } from './types.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';

export interface PendingDelivery {
  readonly correlationId: string;
  readonly address: `0x${string}`;
  readonly message: ServerMessage & { correlationId: string };
  attempts: number;
  timer: ReturnType<typeof setTimeout>;
}

export interface DeliveryManagerOptions {
  /** Timeout in ms before retrying. Default: 5000 */
  readonly ackTimeoutMs?: number;
  /** Max retry attempts. Default: 3 */
  readonly maxRetries?: number;
}

const DEFAULT_ACK_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RETRIES = 3;

export class DeliveryManager {
  private readonly pending = new Map<string, PendingDelivery>();
  private readonly ackTimeoutMs: number;
  private readonly maxRetries: number;

  constructor(
    private readonly sessions: ISessionManager,
    options: DeliveryManagerOptions = {},
  ) {
    this.ackTimeoutMs = options.ackTimeoutMs ?? DEFAULT_ACK_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  }

  /**
   * Send a critical message and track it for ACK-based retry.
   * The message MUST include a `correlationId` field.
   */
  trackCritical(address: `0x${string}`, message: ServerMessage & { correlationId: string }): void {
    const { correlationId } = message;

    // Don't double-track
    if (this.pending.has(correlationId)) return;

    // Send immediately
    this.sessions.notifyPlayer(address, message);

    // Schedule retry timer
    const timer = setTimeout(() => this.retry(correlationId), this.ackTimeoutMs);
    timer.unref(); // Don't block shutdown

    this.pending.set(correlationId, {
      correlationId,
      address,
      message,
      attempts: 1,
      timer,
    });
  }

  /**
   * Acknowledge a message — called when client sends { type: 'ack', correlationId }.
   * Returns true if the correlationId was pending.
   */
  acknowledge(correlationId: string): boolean {
    const delivery = this.pending.get(correlationId);
    if (!delivery) return false;

    clearTimeout(delivery.timer);
    this.pending.delete(correlationId);

    logger.debug('delivery:acked', {
      correlationId,
      address: delivery.address,
      attempts: delivery.attempts,
    });

    return true;
  }

  /** Retry a pending delivery */
  private retry(correlationId: string): void {
    const delivery = this.pending.get(correlationId);
    if (!delivery) return;

    if (delivery.attempts >= this.maxRetries) {
      // Give up — log and remove
      this.pending.delete(correlationId);
      logger.error('delivery:exhausted', {
        correlationId,
        address: delivery.address,
        attempts: delivery.attempts,
        type: delivery.message.type,
      });
      return;
    }

    // Retry: re-send and reschedule
    delivery.attempts++;
    const sent = this.sessions.notifyPlayer(delivery.address, delivery.message);

    if (!sent) {
      // Check if session still exists (backpressure) vs truly offline
      const session = this.sessions.get(delivery.address);
      if (session) {
        // Backpressure — let this attempt count toward maxRetries so we don't loop forever
        logger.warn('delivery:backpressure_retry', {
          correlationId,
          address: delivery.address,
          attempt: delivery.attempts,
          maxRetries: this.maxRetries,
        });
        delivery.timer = setTimeout(() => this.retry(correlationId), this.ackTimeoutMs);
        delivery.timer.unref();
        return;
      }
      // Player disconnected — remove pending
      this.pending.delete(correlationId);
      logger.debug('delivery:player_offline', {
        correlationId,
        address: delivery.address,
      });
      return;
    }

    logger.debug('delivery:retry', {
      correlationId,
      address: delivery.address,
      attempt: delivery.attempts,
    });

    delivery.timer = setTimeout(() => this.retry(correlationId), this.ackTimeoutMs);
    delivery.timer.unref();
  }

  /** Clear all pending deliveries. Called during shutdown. */
  clear(): void {
    for (const delivery of this.pending.values()) {
      clearTimeout(delivery.timer);
    }
    this.pending.clear();
  }

  /** Number of pending deliveries awaiting ACK. */
  get pendingCount(): number {
    return this.pending.size;
  }
}
