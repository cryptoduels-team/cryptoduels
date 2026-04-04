/**
 * Event processor — routes on-chain events to domain handlers.
 *
 * Processes DuelCreated, DuelResolved, DuelCancelled events.
 * Uses idempotency via txHash+logIndex deduplication.
 * Notifies affected players via WebSocket.
 */

import type { Log, PublicClient } from 'viem';
import { decodeEventLog } from 'viem';
import { GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import { vaultAbi, DUEL_FIELD } from '../operator/abi.js';
import { logger } from '../logger.js';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import type { SessionManager } from '../ws/sessions.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { wideLogger } from '../infra/wide-logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { DuelCreatedArgs, DuelResolvedArgs, DuelCancelledArgs, DepositedArgs, WithdrawnArgs, SkillDuelResolvedArgs, SkillDuelDrawArgs } from './types.js';
import crypto from 'node:crypto';
import type { ChessGameManager } from '../chess/game-manager.js';

/** Valid GameType numeric values, derived from the shared enum. */
const VALID_GAME_TYPES = new Set<number>(Object.values(GameType));

/** Skill game types that skip VRF and use server-side resolution. */
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);

/** Validate and convert a raw bigint/number to a typed GameType. */
function toGameType(raw: number | bigint): GameType {
  const n = typeof raw === 'bigint' ? Number(raw) : raw;
  if (!VALID_GAME_TYPES.has(n)) throw new Error(`Unknown gameType: ${n}`);
  return n as GameType;
}

/** Max size of dedup set before cleanup (oldest entries removed) */
const MAX_PROCESSED_EVENTS = 10_000;

export class EventProcessor {
  /** Set of processed event keys (txHash:logIndex) for deduplication */
  private readonly processedEvents = new Set<string>();

  constructor(
    private readonly duelState: DuelStateManager,
    private readonly sessions: SessionManager,
    private readonly matchmaking: IMatchmakingQueue,
    private readonly bus?: TypedEventBus,
    private readonly publicClient?: PublicClient,
    private readonly vaultAddress?: `0x${string}`,
    private readonly deliveryManager?: DeliveryManager,
    private readonly chessGameManager?: ChessGameManager,
  ) {}

  /** Process a batch of on-chain event logs */
  async processLogs(logs: Log[]): Promise<void> {
    for (const log of logs) {
      try {
        await this.processLog(log);
      } catch (err) {
        // Remove from dedup set so it can be retried on next poll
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
      const toDelete = entries.slice(0, entries.length - MAX_PROCESSED_EVENTS / 2);
      for (const key of toDelete) {
        this.processedEvents.delete(key);
      }
    }

    // Decode event — use `as unknown as` since viem's generic return type
    // doesn't narrow with our const ABI tuple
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
      case 'SkillDuelDraw':
        await this.handleSkillDuelDraw(args as unknown as SkillDuelDrawArgs, log);
        break;
    }
  }

  // @security Processes on-chain DuelCreated event. Entry amounts escrowed
  // in Vault contract. Registers duel in local state and tracks VRF request.
  private async handleDuelCreated(
    args: DuelCreatedArgs,
    log: Log,
  ): Promise<void> {
    const duelId = args.duelId.toString();
    const player1 = args.player1.toLowerCase() as `0x${string}`;
    const player2 = args.player2.toLowerCase() as `0x${string}`;
    const gameType = toGameType(args.gameType);

    logger.info('event:duel_created', {
      action: 'duel_creation',
      duelId,
      player1,
      player2,
      gameType,
      tierId: args.tierId,
      entryAmount: args.entryAmount.toString(),
      txHash: log.transactionHash,
    });

    this.duelState.addDuel({
      duelId: args.duelId,
      player1,
      player2,
      gameType,
      tierId: Number(args.tierId),
      entryAmount: args.entryAmount,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });

    // Track VRF request for timeout monitoring.
    // DuelCreated event doesn't include vrfRequestHash — read from on-chain struct.
    if (this.publicClient && this.vaultAddress) {
      try {
        const onChainDuel = await this.publicClient.readContract({
          address: this.vaultAddress,
          abi: vaultAbi,
          functionName: 'duels',
          args: [args.duelId],
        });
        const tuple = onChainDuel as readonly unknown[];
        const vrfRequestHash = tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string;

        if (vrfRequestHash && vrfRequestHash !== '0x0000000000000000000000000000000000000000000000000000000000000000') {
          this.duelState.trackVrfRequest(vrfRequestHash, duelId);
          logger.debug('event:vrf_tracked', { duelId, vrfRequestHash });
        }
      } catch (err) {
        // Non-fatal: VRF timeout monitor can still work without this tracking
        // by scanning active duels directly. Log and continue.
        logger.warn('event:vrf_track_failed', {
          duelId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Notify players with duel ID (now known from chain event).
    // match:found is critical — route through DeliveryManager for ACK-based retry.
    const matchFoundP1 = {
      type: 'match:found' as const,
      correlationId: crypto.randomUUID(),
      payload: {
        duelId,
        opponent: player2,
        gameType,
        entryAmount: args.entryAmount.toString(),
      },
    };
    const matchFoundP2 = {
      type: 'match:found' as const,
      correlationId: crypto.randomUUID(),
      payload: {
        duelId,
        opponent: player1,
        gameType,
        entryAmount: args.entryAmount.toString(),
      },
    };

    if (this.deliveryManager) {
      this.deliveryManager.trackCritical(player1, matchFoundP1);
      this.deliveryManager.trackCritical(player2, matchFoundP2);
    } else {
      this.sessions.notifyPlayer(player1, matchFoundP1);
      this.sessions.notifyPlayer(player2, matchFoundP2);
    }

    // Skill games: init chess game and notify players to start playing.
    // Instant games: notify VRF is pending.
    if (SKILL_TYPES_SET.has(gameType)) {
      if (this.chessGameManager) {
        try {
          // Detect if one player is a bot (best-effort: check session presence)
          const isBot = !this.sessions.get(player1) || !this.sessions.get(player2);
          const gameState = this.chessGameManager.createGame(args.duelId, player1, player2, isBot);

          // Send per-player chess:game_start with their color and opponent
          const p1Start = {
            type: 'chess:game_start' as const,
            correlationId: crypto.randomUUID(),
            payload: {
              duelId,
              color: 'white' as const,
              opponentAddress: player2,
              timeMs: gameState.whiteTimeMs,
            },
          };
          const p2Start = {
            type: 'chess:game_start' as const,
            correlationId: crypto.randomUUID(),
            payload: {
              duelId,
              color: 'black' as const,
              opponentAddress: player1,
              timeMs: gameState.blackTimeMs,
            },
          };

          if (this.deliveryManager) {
            this.deliveryManager.trackCritical(player1, p1Start);
            this.deliveryManager.trackCritical(player2, p2Start);
          } else {
            this.sessions.notifyPlayer(player1, p1Start);
            this.sessions.notifyPlayer(player2, p2Start);
          }

          logger.info('event:skill_game_started', {
            action: 'skill_game_start',
            duelId,
            gameType,
            white: player1,
            black: player2,
          });
        } catch (err) {
          // FATAL: Skill game init failed — duel exists on-chain but no game was created.
          // cancelDuel requires CANCEL_DELAY blocks, so immediate auto-cancel is not possible.
          // Operator must intervene manually to cancel the duel and return funds.
          logger.error('event:skill_game_init_failed', {
            action: 'skill_game_init_error',
            duelId,
            player1,
            player2,
            gameType,
            severity: 'FATAL',
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } else {
        logger.warn('event:skill_game_no_manager', { duelId, gameType });
      }
    } else {
      // Notify both that VRF is being requested — fire-and-forget (progress ping, non-critical)
      this.sessions.notifyPlayers([player1, player2], {
        type: 'duel:resolving',
        payload: { duelId },
      });
    }
  }

  // @security Processes on-chain DuelResolved event. Prize distribution happened on-chain.
  // Updates local state to match verified on-chain result.
  private async handleDuelResolved(
    args: DuelResolvedArgs,
    log: Log,
  ): Promise<void> {
    const duelId = args.duelId.toString();
    const winner = args.winner.toLowerCase() as `0x${string}`;
    const gameType = toGameType(args.gameType);

    logger.info('event:duel_resolved', {
      action: 'duel_resolution',
      duelId,
      winner,
      seed: args.seed.toString(),
      gameType,
      prize: args.prize.toString(),
      fee: args.fee.toString(),
      txHash: log.transactionHash,
    });

    const duel = this.duelState.getDuel(duelId);
    this.duelState.resolveDuel(duelId, winner, args.seed);

    if (duel) {
      // Clear inDuel status in matchmaking
      await this.matchmaking.clearDuel(duel.player1);
      await this.matchmaking.clearDuel(duel.player2);

      // Emit domain event to bus (subscribers: delivery manager, wide logger, etc.)
      this.bus?.emit('DuelResolved', {
        duelId,
        winner,
        loser: duel.player1 === winner ? duel.player2 : duel.player1,
        prize: args.prize.toString(),
        seed: args.seed.toString(),
        gameType,
        txHash: log.transactionHash ?? '',
      });

      // @security Notify both players — critical message with per-player correlationId.
      // Route through DeliveryManager for ACK-based retry to survive micro-disconnects.
      const resolvedPayload = {
        duelId,
        seed: args.seed.toString(),
        winner,
        gameType,
      };

      if (this.deliveryManager) {
        this.deliveryManager.trackCritical(duel.player1, {
          type: 'duel:resolved' as const,
          correlationId: crypto.randomUUID(),
          payload: resolvedPayload,
        });
        this.deliveryManager.trackCritical(duel.player2, {
          type: 'duel:resolved' as const,
          correlationId: crypto.randomUUID(),
          payload: resolvedPayload,
        });
      } else {
        const correlationId = crypto.randomUUID();
        this.sessions.notifyPlayers([duel.player1, duel.player2], {
          type: 'duel:resolved',
          correlationId,
          payload: resolvedPayload,
        });
      }
    }
  }

  // @security Processes on-chain DuelCancelled event. Escrowed funds returned
  // to players by Vault contract. Clears local duel/matchmaking state.
  private async handleDuelCancelled(
    args: DuelCancelledArgs,
    log: Log,
  ): Promise<void> {
    const duelId = args.duelId.toString();

    logger.info('event:duel_cancelled', {
      action: 'duel_cancellation',
      duelId,
      txHash: log.transactionHash,
    });

    const duel = this.duelState.getDuel(duelId);
    this.duelState.cancelDuel(duelId);

    if (duel) {
      await this.matchmaking.clearDuel(duel.player1);
      await this.matchmaking.clearDuel(duel.player2);

      this.bus?.emit('DuelCancelled', {
        duelId,
        player: duel.player1, // initiator not known from event, use player1
        txHash: log.transactionHash ?? '',
      });

      // @security duel:cancelled is critical — route through DeliveryManager
      // for ACK-based retry with per-player correlationId.
      const cancelledPayload = {
        duelId,
        reason: 'Duel cancelled on-chain',
      };

      if (this.deliveryManager) {
        this.deliveryManager.trackCritical(duel.player1, {
          type: 'duel:cancelled' as const,
          correlationId: crypto.randomUUID(),
          payload: cancelledPayload,
        });
        this.deliveryManager.trackCritical(duel.player2, {
          type: 'duel:cancelled' as const,
          correlationId: crypto.randomUUID(),
          payload: cancelledPayload,
        });
      } else {
        const correlationId = crypto.randomUUID();
        this.sessions.notifyPlayers([duel.player1, duel.player2], {
          type: 'duel:cancelled',
          correlationId,
          payload: cancelledPayload,
        });
      }
    }
  }

  // @security Processes on-chain Deposited event. Amount from verified blockchain event
  // (not user input). Post-fact confirmation only — no fund movement here.
  private handleDeposited(args: DepositedArgs, log: Log): void {
    const player = args.player.toLowerCase() as `0x${string}`;
    logger.info('event:deposited', {
      action: 'deposit',
      playerId: player,
      amount: args.amount.toString(),
      txHash: log.transactionHash,
      timestamp: new Date().toISOString(),
    });

    this.bus?.emit('BalanceChanged', {
      address: player,
      type: 'deposit',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });

    wideLogger.balanceChanged({
      address: player,
      type: 'deposit',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });
  }

  // @security Processes on-chain Withdrawn event. Amount from verified blockchain event.
  // Post-fact confirmation — funds already moved on-chain.
  private handleWithdrawn(args: WithdrawnArgs, log: Log): void {
    const player = args.player.toLowerCase() as `0x${string}`;
    logger.info('event:withdrawn', {
      action: 'withdrawal',
      playerId: player,
      amount: args.amount.toString(),
      txHash: log.transactionHash,
      timestamp: new Date().toISOString(),
    });

    this.bus?.emit('BalanceChanged', {
      address: player,
      type: 'withdrawal',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });

    wideLogger.balanceChanged({
      address: player,
      type: 'withdrawal',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });
  }

  // @security Processes on-chain SkillDuelResolved event. Prize distributed on-chain.
  // Updates local state, clears matchmaking, notifies players.
  private async handleSkillDuelResolved(
    args: SkillDuelResolvedArgs,
    log: Log,
  ): Promise<void> {
    const duelId = args.duelId.toString();
    const winner = args.winner.toLowerCase() as `0x${string}`;
    const gameType = toGameType(args.gameType);

    logger.info('event:skill_duel_resolved', {
      action: 'skill_duel_resolution',
      duelId,
      winner,
      replayHash: args.replayHash,
      gameType,
      prize: args.prize.toString(),
      fee: args.fee.toString(),
      txHash: log.transactionHash,
    });

    const duel = this.duelState.getDuel(duelId);
    // Resolve with seed=0n since skill games don't use VRF seed
    this.duelState.resolveDuel(duelId, winner, 0n);

    if (duel) {
      await this.matchmaking.clearDuel(duel.player1);
      await this.matchmaking.clearDuel(duel.player2);

      this.bus?.emit('DuelResolved', {
        duelId,
        winner,
        loser: duel.player1 === winner ? duel.player2 : duel.player1,
        prize: args.prize.toString(),
        seed: '0',
        gameType,
        txHash: log.transactionHash ?? '',
      });

      // duel:resolved expects seed field — use '0' for skill games (no VRF)
      const resolvedPayload = {
        duelId,
        seed: '0',
        winner,
        gameType,
      };

      if (this.deliveryManager) {
        this.deliveryManager.trackCritical(duel.player1, {
          type: 'duel:resolved' as const,
          correlationId: crypto.randomUUID(),
          payload: resolvedPayload,
        });
        this.deliveryManager.trackCritical(duel.player2, {
          type: 'duel:resolved' as const,
          correlationId: crypto.randomUUID(),
          payload: resolvedPayload,
        });
      } else {
        this.sessions.notifyPlayers([duel.player1, duel.player2], {
          type: 'duel:resolved',
          correlationId: crypto.randomUUID(),
          payload: resolvedPayload,
        });
      }

      // Send chess:game_over so the frontend ends the game UI.
      // The frontend's useChessWebSocket only listens for chess:game_over to end the game.
      const gameOverPayload = {
        duelId,
        winner,
        reason: 'checkmate' as const, // Generic — actual reason was in game manager
        replayHash: args.replayHash as string,
      };

      if (this.deliveryManager) {
        this.deliveryManager.trackCritical(duel.player1, {
          type: 'chess:game_over' as const,
          correlationId: crypto.randomUUID(),
          payload: gameOverPayload,
        });
        this.deliveryManager.trackCritical(duel.player2, {
          type: 'chess:game_over' as const,
          correlationId: crypto.randomUUID(),
          payload: gameOverPayload,
        });
      } else {
        this.sessions.notifyPlayers([duel.player1, duel.player2], {
          type: 'chess:game_over',
          correlationId: crypto.randomUUID(),
          payload: gameOverPayload,
        });
      }
    } else {
      logger.warn('event:skill_duel_resolved_missing_local_state', {
        duelId,
        winner,
        gameType,
        txHash: log.transactionHash,
      });
    }
  }

  // @security Processes on-chain SkillDuelDraw event. Escrow returned to both players.
  // Clears matchmaking state, notifies players via chess:game_over.
  private async handleSkillDuelDraw(
    args: SkillDuelDrawArgs,
    log: Log,
  ): Promise<void> {
    const duelId = args.duelId.toString();
    const gameType = toGameType(args.gameType);

    logger.info('event:skill_duel_draw', {
      action: 'skill_duel_draw',
      duelId,
      replayHash: args.replayHash,
      gameType,
      txHash: log.transactionHash,
    });

    const duel = this.duelState.getDuel(duelId);
    // Cancel (draw = funds returned, not resolved with winner)
    this.duelState.cancelDuel(duelId);

    if (duel) {
      await this.matchmaking.clearDuel(duel.player1);
      await this.matchmaking.clearDuel(duel.player2);

      this.bus?.emit('DuelCancelled', {
        duelId,
        player: duel.player1,
        txHash: log.transactionHash ?? '',
      });

      // Use chess:game_over with winner=null for draws — matches the existing ServerMessage type
      const drawPayload = {
        duelId,
        winner: null as `0x${string}` | null,
        reason: 'draw' as const,
        replayHash: args.replayHash as string,
      };

      if (this.deliveryManager) {
        this.deliveryManager.trackCritical(duel.player1, {
          type: 'chess:game_over' as const,
          correlationId: crypto.randomUUID(),
          payload: drawPayload,
        });
        this.deliveryManager.trackCritical(duel.player2, {
          type: 'chess:game_over' as const,
          correlationId: crypto.randomUUID(),
          payload: drawPayload,
        });
      } else {
        this.sessions.notifyPlayers([duel.player1, duel.player2], {
          type: 'chess:game_over',
          correlationId: crypto.randomUUID(),
          payload: drawPayload,
        });
      }
    } else {
      logger.warn('event:skill_duel_draw_missing_local_state', {
        duelId,
        gameType,
        txHash: log.transactionHash,
      });
    }
  }
}
