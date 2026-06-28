/**
 * Shared domain event types — single source of truth for on-chain event contracts.
 *
 * These are the "pure" domain events that both worker and any future consumer
 * (subgraph, analytics, frontend) can import. Worker enriches these with
 * worker-specific fields (txHash, etc.) in its own DomainEvents interface.
 *
 * Discriminated union on `eventType` enables exhaustive handling in switch/case.
 */

import type { GameType } from './duel.js';

/** Base interface for all domain events */
export interface DomainEvent {
  /** Discriminant for exhaustive switch/case */
  readonly eventType: string;
  /** Unix timestamp (ms) when the event was processed */
  readonly timestamp: number;
  /** Aggregate ID (duel ID, player address, etc.) */
  readonly aggregateId: string;
}

/** On-chain DuelCreated event confirmed — both players escrowed */
export interface DuelCreatedEvent extends DomainEvent {
  readonly eventType: 'DuelCreated';
  readonly duelId: string;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: GameType;
  readonly tierId: number;
  readonly entryAmount: string;
}

/** On-chain DuelResolved event confirmed — prize distributed on-chain */
export interface DuelResolvedEvent extends DomainEvent {
  readonly eventType: 'DuelResolved';
  readonly duelId: string;
  readonly winner: `0x${string}`;
  readonly loser: `0x${string}`;
  readonly prize: string;
  readonly seed: string;
  readonly gameType: GameType;
}

/** On-chain DuelCancelled event confirmed — escrowed funds returned */
export interface DuelCancelledEvent extends DomainEvent {
  readonly eventType: 'DuelCancelled';
  readonly duelId: string;
  readonly player: `0x${string}`;
}

/** Union of all duel domain events — use for exhaustive handling */
export type DuelEvent = DuelCreatedEvent | DuelResolvedEvent | DuelCancelledEvent;
