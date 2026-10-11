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
import type { PongReplayEntry } from '@cryptoduels/shared/games/pong/types';
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ChessEndReason, ReplayEntry } from '../chess/types.js';
import { logger } from '../logger.js';

// ── Domain Event Definitions ──────────────────────────────────────────

export interface DomainEvents {
  /** On-chain DuelCreated event confirmed */
  DuelCreated: {
    duelId: string;
    player1: `0x${string}`;
    player2: `0x${string}`;
    gameType: GameType;
    entryAmount: string;
    txHash: string;
  };

  /** On-chain DuelResolved event confirmed */
  DuelResolved: {
    duelId: string;
    winner: `0x${string}`;
    loser: `0x${string}`;
    prize: string;
    seed: string;
    gameType: GameType;
    txHash: string;
  };

  /** On-chain DuelCancelled event confirmed */
  DuelCancelled: {
    duelId: string;
    player: `0x${string}`;
    txHash: string;
  };

  /** On-chain DuelExpired event confirmed (ADR-0021 permissionless refund) */
  DuelExpired: {
    duelId: string;
    player: `0x${string}`;
    txHash: string;
  };

  /** Two players matched in matchmaking queue */
  PlayerMatched: {
    player1: `0x${string}`;
    player2: `0x${string}`;
    tierId: number;
    gameType: GameType;
    player1WaitMs: number;
    player2WaitMs: number;
  };

  /** Matchmaking queue state changed (join/leave/match) */
  MatchmakingUpdated: {
    tierId: number;
    /** `undefined` = instant bucket (random pool, game assigned at pair time). */
    gameType: GameType | undefined;
    queueDepth: number;
  };

  /** On-chain deposit or withdrawal confirmed */
  BalanceChanged: {
    address: `0x${string}`;
    type: 'deposit' | 'withdrawal';
    amount: string;
    txHash: string;
  };

  /** Player connected or disconnected from WebSocket */
  PlayerConnectionChanged: {
    address: `0x${string}`;
    connected: boolean;
  };

  /** Chess game ended — trigger on-chain resolution saga */
  ChessGameEnded: {
    duelId: bigint;
    winner: `0x${string}` | null;
    reason: ChessEndReason;
    replayLog: ReplayEntry[];
    /** Address of the white player (carried into game-resolution / anti-cheat). */
    whiteAddress: `0x${string}`;
    /** Address of the black player (carried into game-resolution / anti-cheat). */
    blackAddress: `0x${string}`;
    /** True if the game involved the bot (analysis must skip). */
    isBot: boolean;
  };

  /** Pong game ended — trigger on-chain resolution saga (T17 / P2b) */
  PongGameEnded: {
    duelId: bigint;
    winner: `0x${string}` | null;
    reason: 'points' | 'time' | 'forfeit' | 'sudden_death' | 'golden_goal' | 'draw';
    replayLog: PongReplayEntry[];
    seed: number;
    timeRemainingMs: number;
    p1Address: `0x${string}`;
    p2Address: `0x${string}`;
  };

  /** Compensation retry exhausted for a player — requires manual intervention */
  CompensationEscalation: {
    player: `0x${string}`;
    error: string;
    step: string;
    errors?: Array<{ step: string; error: string }>;
  };

  /** VRF callback timed out for a duel — detected by VrfTimeoutMonitor */
  VrfTimeout: {
    duelId: string;
    player1: `0x${string}`;
    player2: `0x${string}`;
    createdAt: number;
    ageMs: number;
    onChainStatus: 'ACTIVE' | 'RESOLVED' | 'CANCELLED';
  };

  /** On-chain DuelSeedStored event — VRF callback carrying the draw seed */
  DuelSeedStored: {
    duelId: bigint;
    seed: bigint;
  };
}

// ── Type-Safe Event Bus ───────────────────────────────────────────────

export type DomainEventName = keyof DomainEvents;
export type DomainEventHandler<E extends DomainEventName> = (
  payload: Readonly<DomainEvents[E]>,
) => void;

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
  emit<E extends DomainEventName>(event: E, payload: Readonly<DomainEvents[E]>): void {
    const listeners = this.emitter.rawListeners(event);
    if (listeners.length === 0) {
      logger.debug('bus:no_listeners', { event });
      return;
    }

    for (const listener of listeners) {
      try {
        // Cast: payload is already typed as DomainEvents[E] at the call site;
        // readonly is a contract guarantee that subscribers won't mutate it.
        const result = (listener as (p: Readonly<DomainEvents[E]>) => unknown)(payload);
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
