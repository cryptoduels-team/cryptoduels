/**
 * CompensationMonitor — subscribes to CompensationEscalation domain events.
 *
 * When clearDuelWithRetry exhausts all retries in the create-duel saga, a
 * CompensationEscalation event is emitted. Without a subscriber, that incident
 * is invisible in production. This monitor closes that gap by:
 *   1. Logging a canonical error entry for alerting integrations.
 *   2. Accumulating incidents in-memory so the operator can query them at
 *      runtime (e.g. via a future admin endpoint).
 *
 * Pattern: StatsBroadcaster — bus injected via constructor, start()/stop()
 * control the subscription lifecycle. start() is idempotent.
 */

import type { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';

export interface Escalation {
  readonly player: `0x${string}`;
  readonly error: string;
  readonly step: string;
  /** Unix epoch ms — when the monitor received the incident. */
  readonly receivedAt: number;
}

export class CompensationMonitor {
  private unsubscribe: (() => void) | null = null;
  private readonly escalations: Escalation[] = [];

  constructor(private readonly bus: TypedEventBus) {}

  /** Subscribe to CompensationEscalation events. Idempotent. */
  start(): void {
    if (this.unsubscribe) return;

    this.unsubscribe = this.bus.on('CompensationEscalation', (payload) => {
      this.handleEscalation(payload.player, payload.error, payload.step);
    });
  }

  /** Unsubscribe from the event bus. Idempotent. */
  stop(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }

  /** Immutable snapshot of all escalation incidents recorded so far. */
  getEscalations(): readonly Escalation[] {
    return [...this.escalations];
  }

  /** Total number of escalation incidents recorded. */
  get size(): number {
    return this.escalations.length;
  }

  /**
   * Handle a single escalation — log critical entry and accumulate incident.
   *
   * Must NEVER throw: the TypedEventBus already wraps subscribers in try/catch,
    * but defensive hygiene is required by the project contract (AGENTS.md).
   * Both logger.error and array push are non-throwing by nature.
   */
  private handleEscalation(
    player: `0x${string}`,
    error: string,
    step: string,
  ): void {
    // Canonical critical log — integration point for future alerting (PagerDuty, etc.).
    // Action uses the project's `namespace:event` convention (cf. saga:clearDuel:exhausted).
    logger.error('compensation:escalation', { player, error, step });

    this.escalations.push({
      player,
      error,
      step,
      receivedAt: Date.now(),
    });
  }
}
