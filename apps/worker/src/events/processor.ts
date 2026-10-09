/**
 * Event processor — routes on-chain events (DuelCreated, DuelResolved,
 * DuelCancelled, Deposited, Withdrawn, SkillDuelResolved, SkillDuelDrawDecided)
 * to domain handlers using txHash+logIndex deduplication.
 */

import { GameType, KNOWN_GAME_TYPE_VALUES } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { Log, PublicClient } from 'viem';
import { decodeEventLog } from 'viem';
import type { ChessGameManager } from '../chess/game-manager.js';
import type { DuelStateManager } from '../duels/state.js';
import type { GameEndContext, PongGameManager } from '../games/pong/game-manager.js';
import { recordResolvedDuelActivity } from '../infra/activity-feed.js';
import type { DomainEvents, TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { handleDepositedEvent, handleWithdrawnEvent } from './balance-handlers.js';
import { startChessDuel } from './chess-handlers.js';
import { handleDuelCancelled } from './commands/cancelled.js';
import { handleDuelCreated } from './commands/created.js';
import { handleDuelResolved } from './commands/resolved.js';
import { startPongDuel } from './pong-handlers.js';
import { handleSkillDuelDrawDecidedEvent, handleSkillDuelResolvedEvent } from './skill-handlers.js';
import type {
  DepositedArgs,
  DuelCancelledArgs,
  DuelCreatedArgs,
  DuelResolvedArgs,
  SkillDuelDrawDecidedArgs,
  SkillDuelResolvedArgs,
  WithdrawnArgs,
} from './types.js';

/** Convert a viem Log blockTimestamp (bigint of Unix seconds) to Unix ms. */
function blockTimestampToMs(blockTimestamp: bigint | number | null | undefined): number {
  if (blockTimestamp == null) return Date.now();
  // viem returns block timestamps as bigint seconds; normalize to ms exactly once.
  return Number(blockTimestamp) * 1000;
}

/** Validate and convert a raw bigint/number to a typed GameType. */
function toGameType(raw: number | bigint): GameType {
  // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalent — uint8 gameType always decodes to a number via viem, so the bigint coercion branch is unreachable from event processing
  const n = typeof raw === 'bigint' ? Number(raw) : raw;
  if (!KNOWN_GAME_TYPE_VALUES.has(n)) {
    // Stryker disable next-line CallExpression: equivalent — processLogs' catch stringifies a non-Error throw into the same telemetry path, so the Error value is unobservable
    throw new Error(`Unknown gameType: ${n}`);
  }
  return n as GameType;
}

/** Dedup set bound: past this, oldest keys are evicted (halved) — see processLog. */
export const MAX_PROCESSED_EVENTS = 10_000;

export class EventProcessor {
  /** Set of processed event keys (txHash:logIndex) for deduplication */
  private readonly processedEvents = new Set<string>();

  /**
   * DuelIds whose seed-stored no-bus error was already logged (spam guard).
   * Bounded: cleared when it crosses the cap so a permanently missing bus
   * degrades to periodic re-logging instead of unbounded memory growth.
   */
  private readonly seedStoredNoBusWarned = new Set<string>();
  private static readonly SEED_STORED_WARN_CAP = 1_000;

  constructor(
    private readonly duelState: DuelStateManager,
    private readonly sessions: SessionManager,
    private readonly matchmaking: IMatchmakingQueue,
    private readonly bus?: TypedEventBus,
    private readonly publicClient?: PublicClient,
    private readonly vaultAddress?: `0x${string}`,
    private readonly deliveryManager?: DeliveryManager,
    private readonly chessGameManager?: ChessGameManager,
    private readonly pongGameManager?: PongGameManager,
    private readonly pongEndedGames?: Map<bigint, { reason: GameEndContext['reason'] }>,
    private readonly redis?: Redis,
    private readonly useXstate: boolean = false,
  ) {}

  /**
   * @security Verify transaction receipt status before processing events.
   * receipt.status === 'success' ≠ event correctness, but it's a prerequisite:
   * a reverted tx should NEVER cause state mutation. Returns true if the tx
   * succeeded or if verification is unavailable (no publicClient / RPC error).
   *
   * Batches receipt checks per txHash to avoid redundant RPC calls when
   * multiple events come from the same transaction.
   */
  private async verifyReceiptBatch(logs: Log[]): Promise<Map<string, boolean>> {
    const receiptStatus = new Map<string, boolean>();
    if (!this.publicClient) return receiptStatus;

    // Deduplicate txHashes within the batch (filter nulls from viem Log type)
    const uniqueTxHashes = [
      ...new Set(logs.map((l) => l.transactionHash).filter((h): h is `0x${string}` => !!h)),
    ];

    await Promise.allSettled(
      uniqueTxHashes.map(async (txHash) => {
        try {
          // Stryker disable next-line OptionalChaining: equivalent — the `if (!this.publicClient) return` guard above proves publicClient set, so ?. never short-circuits here
          const receipt = await this.publicClient?.getTransactionReceipt({ hash: txHash });
          receiptStatus.set(txHash, receipt?.status === 'success');
        } catch {
          // @security Receipt check failure is non-fatal — process the event
          // defensively. The worst case is processing a reverted event, which
          // is bounded by idempotent handlers (same end state on replay).
          logger.warn('events:receipt_check_failed', { txHash });
          // Defensive mode: NO set(true) here — an absent key passes the
          // has() && !get() gate below, so the event is processed identically
          // while the map stays free of phantom successes.
        }
      }),
    );

    return receiptStatus;
  }

  /** Process a batch of on-chain event logs */
  async processLogs(logs: Log[]): Promise<void> {
    // @security Pre-verify receipt status for ALL events in the batch.
    // This gates every event behind a success check and batches receipt
    // RPC calls per unique txHash.
    const receiptStatus = await this.verifyReceiptBatch(logs);

    for (const log of logs) {
      try {
        // @security Skip events from reverted transactions — receipt status
        // is checked per-txHash, not per-log. If receipt check was unavailable
        // (no publicClient or RPC error), receiptStatus map is empty and we
        // fall through to process normally (defensive mode).
        const txHash = log.transactionHash;
        if (txHash && receiptStatus.has(txHash) && !receiptStatus.get(txHash)) {
          logger.warn('events:skipping_reverted_tx', {
            txHash,
            logIndex: log.logIndex,
          });
          continue;
        }

        await this.processLog(log);
      } catch (err) {
        // @security Remove from dedup set so this event can be retried on the
        // next poll. Safe because each downstream mutation is idempotent by
        // duelId (`addDuel` overwrites the same key, `resolveDuel` checks
        // status, `cancelDuel` likewise) — replaying the event after partial
        // failure produces the same end state, not a duplicate write.
        const eventKey = `${log.transactionHash}:${log.logIndex}`;
        this.processedEvents.delete(eventKey);
        logger.error('events:process_log_failed', {
          txHash: log.transactionHash,
          logIndex: log.logIndex,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private async processLog(log: Log): Promise<void> {
    // Deduplication: skip already-processed events
    const eventKey = `${log.transactionHash}:${log.logIndex}`;
    if (this.processedEvents.has(eventKey)) return;
    this.processedEvents.add(eventKey);

    // Cleanup dedup set if too large
    if (this.processedEvents.size > MAX_PROCESSED_EVENTS) {
      const entries = Array.from(this.processedEvents);
      const evictCount = entries.length - MAX_PROCESSED_EVENTS / 2;
      for (const stale of entries.slice(0, evictCount)) {
        this.processedEvents.delete(stale);
      }
    }

    let decoded: { eventName: string; args: unknown };
    try {
      decoded = decodeEventLog({
        abi: vaultAbi,
        data: log.data,
        topics: log.topics,
      }) as unknown as { eventName: string; args: unknown };
    } catch {
      logger.warn('events:decode_failed', {
        txHash: log.transactionHash,
        logIndex: log.logIndex,
      });
      return;
    }

    // `as unknown as X` is needed: viem widens the return to Record<string, unknown>
    // when ABI is not narrowed — runtime shape is correct, types can't see that.
    const args = decoded.args as Record<string, unknown>;

    switch (decoded.eventName) {
      case 'DuelCreated':
        await this.handleDuelCreated(args as unknown as DuelCreatedArgs, log);
        break;
      case 'DuelResolved':
        await this.handleDuelResolved(args as unknown as DuelResolvedArgs, log);
        break;
      case 'DuelCancelled':
        await this.handleDuelCancelled(args as unknown as DuelCancelledArgs, log);
        break;
      case 'Deposited':
        this.handleDeposited(args as unknown as DepositedArgs, log);
        break;
      case 'Withdrawn':
        this.handleWithdrawn(args as unknown as WithdrawnArgs, log);
        break;
      case 'SkillDuelResolved':
        await this.handleSkillDuelResolved(args as unknown as SkillDuelResolvedArgs, log);
        break;
      case 'SkillDuelDrawDecided':
        await this.handleSkillDuelDrawDecided(args as unknown as SkillDuelDrawDecidedArgs, log);
        break;
      case 'DuelSeedStored':
        this.handleDuelSeedStored(args as unknown as DomainEvents['DuelSeedStored']);
        break;
      default:
        // Defensive: viem decoded an event the switch does not route — the
        // topic0 map filters unknown selectors upstream, so reaching here means
        // vaultAbi knows the event but the processor does not. Intentional
        // soft-drop: warn (not error/rethrow) because the event caused no state
        // mutation, is not deduped-retried, and a contract upgrade adding events
        // is a planned-change scenario, not an incident. Monitor
        // events:unhandled_event — a sustained count after an upgrade means a
        // handler is missing.
        logger.warn('events:unhandled_event', { eventName: decoded.eventName });
    }
  }

  // @security Processes on-chain DuelCreated event. Entry amounts escrowed
  // in Vault contract. Registers duel in local state and tracks VRF request.
  private async handleDuelCreated(args: DuelCreatedArgs, log: Log): Promise<void> {
    // Validate BEFORE any state mutation: an invalid gameType throws here,
    // the dedup key is released by processLogs, and the event retries —
    // instead of registering a duel with an unroutable gameType first.
    toGameType(args.gameType);
    await handleDuelCreated(
      args,
      {
        txHash: log.transactionHash ?? '',
        // Stryker disable next-line LogicalOperator: equivalent — ctx.logIndex is declared by the command context but never read downstream, so the ?? fallback is unobservable
        logIndex: log.logIndex ?? 0,
      },
      {
        duelState: this.duelState,
        sessions: this.sessions,
        bus: this.bus,
        deliveryManager: this.deliveryManager,
        publicClient: this.publicClient,
        vaultAddress: this.vaultAddress,
      },
    );

    // Skill game routing stays here — it depends on chess/pong managers
    // not available in the command handler interface.
    const duelId = args.duelId.toString();
    const player1 = args.player1.toLowerCase() as `0x${string}`;
    const player2 = args.player2.toLowerCase() as `0x${string}`;
    const gameType = toGameType(args.gameType);

    if (gameType === GameType.CHESS) {
      if (this.chessGameManager) {
        startChessDuel(args, player1, player2, {
          chessManager: this.chessGameManager,
          sessions: this.sessions,
          deliveryManager: this.deliveryManager,
        });
      } else {
        logger.warn('event:skill_game_no_manager', { duelId, gameType });
      }
    } else if (gameType === GameType.PONG) {
      if (this.pongGameManager) {
        startPongDuel(args, player1, player2, {
          pongManager: this.pongGameManager,
          sessions: this.sessions,
          deliveryManager: this.deliveryManager,
        });
      } else {
        logger.warn('event:pong_no_manager', { duelId, gameType });
      }
    } else {
      this.sessions.notifyPlayers([player1, player2], {
        type: 'duel:resolving',
        payload: { duelId },
      });
    }
  }

  // @security Processes on-chain DuelResolved event. Prize distribution happened on-chain.
  // Updates local state to match verified on-chain result.
  private async handleDuelResolved(args: DuelResolvedArgs, log: Log): Promise<void> {
    // Activity feed: capture participants BEFORE the command finalizes and
    // removes the duel from state — after it, getDuel() would be undefined
    // and the feed would silently lose the loser field.
    const feedDuel = this.redis ? this.duelState.getDuel(args.duelId.toString()) : undefined;

    await handleDuelResolved(
      args,
      {
        txHash: log.transactionHash ?? '',
        // Stryker disable next-line LogicalOperator: equivalent — ctx.logIndex is declared by the command context but never read downstream, so the ?? fallback is unobservable
        logIndex: log.logIndex ?? 0,
        blockNumber: log.blockNumber ?? undefined,
        blockTimestamp: log.blockTimestamp ?? undefined,
      },
      {
        duelState: this.duelState,
        sessions: this.sessions,
        matchmaking: this.matchmaking,
        bus: this.bus,
        deliveryManager: this.deliveryManager,
        useXstate: this.useXstate,
        redis: this.redis,
      },
    );

    // Activity feed — producer (best-effort, DECOUPLED from the pipeline).
    if (this.redis) {
      // Deliberately NOT awaited: awaiting couples duel-event processing — and with
      // it the players' resolution notifications — to the health of a non-essential
      // feed. A degraded Redis would stall the pipeline that announces duels, which
      // is a far worse failure than a late feed entry. Order is still guaranteed:
      // these writes go to the same Redis connection, and Redis executes commands
      // from a single connection in order.
      const blockTs = log.blockTimestamp;
      void recordResolvedDuelActivity(this.redis, {
        duelId: args.duelId.toString(),
        gameType: args.gameType as GameType,
        winner: args.winner.toLowerCase() as `0x${string}`,
        // Derive loser from the duel captured before command finalization
        // (same convention as events/commands/resolved.ts).
        loser: (() => {
          if (!feedDuel) return undefined;
          const winnerLower = args.winner.toLowerCase();
          if (feedDuel.player1.toLowerCase() === winnerLower) return feedDuel.player2;
          if (feedDuel.player2.toLowerCase() === winnerLower) return feedDuel.player1;
          return undefined;
        })(),
        prize: args.prize.toString(),
        blockNumber: log.blockNumber?.toString() ?? '',
        resolvedAt: blockTimestampToMs(blockTs),
        txHash: log.transactionHash ?? '',
      }).catch(() => {
        // The function swallows its own errors; this catch is the belt to those
        // braces. A detached promise that rejects becomes an unhandled rejection,
        // and a best-effort feed is never worth taking the process down for.
      });
    }
  }

  // @security Processes on-chain DuelCancelled event. Escrowed funds returned
  // to players by Vault contract. Clears local duel/matchmaking state.
  private async handleDuelCancelled(args: DuelCancelledArgs, log: Log): Promise<void> {
    await handleDuelCancelled(
      args,
      {
        txHash: log.transactionHash ?? '',
        // Stryker disable next-line LogicalOperator: equivalent — ctx.logIndex is declared by the command context but never read downstream, so the ?? fallback is unobservable
        logIndex: log.logIndex ?? 0,
      },
      {
        duelState: this.duelState,
        sessions: this.sessions,
        matchmaking: this.matchmaking,
        bus: this.bus,
        deliveryManager: this.deliveryManager,
      },
    );
  }

  // @security Processes on-chain Deposited event. Amount from verified blockchain event
  // (not user input). Post-fact confirmation only — no fund movement here.
  private handleDeposited(args: DepositedArgs, log: Log): void {
    handleDepositedEvent(args, log, { bus: this.bus });
  }

  // @security Processes on-chain Withdrawn event. Amount from verified blockchain event.
  // Post-fact confirmation — funds already moved on-chain.
  private handleWithdrawn(args: WithdrawnArgs, log: Log): void {
    handleWithdrawnEvent(args, log, { bus: this.bus });
  }

  // @security Processes on-chain SkillDuelResolved event. Prize distributed on-chain.
  private async handleSkillDuelResolved(args: SkillDuelResolvedArgs, log: Log): Promise<void> {
    const gameType = toGameType(args.gameType);
    await handleSkillDuelResolvedEvent(args, log, gameType, {
      duelState: this.duelState,
      sessions: this.sessions,
      matchmaking: this.matchmaking,
      bus: this.bus,
      deliveryManager: this.deliveryManager,
      pongGameManager: this.pongGameManager,
      pongEndedGames: this.pongEndedGames,
    });
  }

  // @security Processes on-chain SkillDuelDrawDecided event. Prize paid on-chain
  // with a VRF-decided winner. gameType is self-describing in the event args
  // so the handler works even when the worker has no local state for the duel.
  private async handleSkillDuelDrawDecided(
    args: SkillDuelDrawDecidedArgs,
    log: Log,
  ): Promise<void> {
    const gameType = toGameType(args.gameType);
    await handleSkillDuelDrawDecidedEvent(args, log, gameType, {
      duelState: this.duelState,
      sessions: this.sessions,
      matchmaking: this.matchmaking,
      bus: this.bus,
      deliveryManager: this.deliveryManager,
      pongGameManager: this.pongGameManager,
      pongEndedGames: this.pongEndedGames,
    });
  }

  /**
   * Processes on-chain DuelSeedStored event — VRF fulfilled for a skill draw.
   * Emits a domain event so the chess/pong resolvers can resolve the draw.
   */
  private handleDuelSeedStored(payload: DomainEvents['DuelSeedStored']): void {
    if (!this.bus) {
      // Draw resolution is fund-adjacent (gates skill-duel payout display):
      // losing this event without a signal would stall the draw silently.
      // Throw (not return) so the dedup key is released and the event retries
      // on the next poll — consistent with the processor retry-by-design
      // contract for every other handler failure. The error is logged once
      // per duel so a permanently missing bus cannot spam the feed.
      const duelId = payload.duelId.toString();
      if (this.seedStoredNoBusWarned.size >= EventProcessor.SEED_STORED_WARN_CAP) {
        this.seedStoredNoBusWarned.clear();
      }
      if (!this.seedStoredNoBusWarned.has(duelId)) {
        this.seedStoredNoBusWarned.add(duelId);
        logger.error('events:seed_stored_no_bus', { duelId });
      }
      throw new Error('events:seed_stored_no_bus — event bus unavailable');
    }
    this.seedStoredNoBusWarned.delete(payload.duelId.toString());
    this.bus.emit('DuelSeedStored', payload);
    logger.info('events:seed_stored', {
      duelId: payload.duelId.toString(),
    });
  }
}
