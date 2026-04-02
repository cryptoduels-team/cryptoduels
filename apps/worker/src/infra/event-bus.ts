/**
 * Typed domain event bus — decouples event producers from consumers.
 *
 * Replaces direct method calls between modules (e.g., EventProcessor → Sessions)
 * with a publish/subscribe pattern that allows multiple subscribers per event.
 *
 * Usage:
 *   bus.emit('DuelResolved', { duelId, winner, ... });
 *   bus.on('DuelResolved', (payload) => { ... });
 */
import { EventEmitter } from 'node:events';
import { logger } from '../logger.js';

// ── Domain Event Definitions ──────────────────────────────────────────

export interface DomainEvents {
  /** On-chain DuelCreated event confirmed */
  DuelCreated: {
    duelId: string;
    player1: string;
    player2: string;
    gameType: number;
    entryAmount: bigint;
    txHash: string;
  };

  /** On-chain DuelResolved event confirmed */
  DuelResolved: {
    duelId: string;
    winner: string;
    loser: string;
    prize: bigint;
    seed: bigint;
    gameType: number;
    txHash: string;
  };

  /** On-chain DuelCancelled event confirmed */
  DuelCancelled: {
    duelId: string;
    player: string;
    txHash: string;
  };

  /** Two players matched in matchmaking queue */
  PlayerMatched: {
    player1: string;
    player2: string;
    tierId: number;
    gameType: number;
    player1WaitMs: number;
    player2WaitMs: number;
  };

  /** Matchmaking queue state changed (join/leave/match) */
  MatchmakingUpdated: {
    tierId: number;
    gameType: number;
    queueDepth: number;
  };

  /** On-chain deposit or withdrawal confirmed */
  BalanceChanged: {
    address: string;
    type: 'deposit' | 'withdrawal';
    amount: bigint;
    txHash: string;
  };

  /** Player connected or disconnected from WebSocket */
  PlayerConnectionChanged: {
    address: string;
    connected: boolean;
  };
}

// ── Type-Safe Event Bus ───────────────────────────────────────────────

export type DomainEventName = keyof DomainEvents;
export type DomainEventHandler<E extends DomainEventName> = (payload: DomainEvents[E]) => void;

/**
 * Type-safe event bus backed by Node.js EventEmitter.
 * Enforces payload types at compile time.
 */
export class TypedEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    // Raise the default limit — we may have multiple subscribers per event
    this.emitter.setMaxListeners(50);
  }

  /** Subscribe to a domain event. Returns unsubscribe function. */
  on<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): () => void {
    this.emitter.on(event, handler as (...args: unknown[]) => void);
    return () => this.emitter.off(event, handler as (...args: unknown[]) => void);
  }

  /** Subscribe to a domain event — fires once then auto-unsubscribes. */
  once<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): void {
    this.emitter.once(event, handler as (...args: unknown[]) => void);
  }

  /** Emit a domain event to all subscribers. Errors in subscribers are caught and logged. */
  emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void {
    const listeners = this.emitter.rawListeners(event);
    if (listeners.length === 0) {
      logger.debug('bus:no_listeners', { event });
      return;
    }

    for (const listener of listeners) {
      try {
        const result = (listener as (p: DomainEvents[E]) => unknown)(payload);
        // If the subscriber returns a Promise, attach a .catch() to prevent unhandled rejections
        if (result != null && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch((err: unknown) => {
            logger.error('bus:async_subscriber_error', {
              event,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }
      } catch (err) {
        // A subscriber threw synchronously — log but don't crash the emitter
        logger.error('bus:subscriber_error', {
          event,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /** Remove all listeners. Used during shutdown. */
  removeAllListeners(): void {
    this.emitter.removeAllListeners();
  }

  /** Get subscriber count for a specific event. */
  listenerCount(event: DomainEventName): number {
    return this.emitter.listenerCount(event);
  }
}
