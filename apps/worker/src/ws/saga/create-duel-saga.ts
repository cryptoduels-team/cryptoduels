/**
 * Create Duel Saga — orchestrates the match→notify→compensation flow.
 *
 * After ADR-0036 (queue-entry-payments T4), the worker no longer signs
 * createDuel. The pairing saga now only notifies both players to call
 * createDuelFromQueue() themselves (permissionless in the new contract;
 * stakes already escrowed by enterQueue).
 *
 * Steps:
 *   1. on-chain inDuel pre-flight check — best-effort guard
 *   2. notify both players (match:commit_required) — best-effort
 *
 * No match:pending step (bot-consent-settlement-fix S2, enterprise-review
 * B1/B2): the client reducer accepts match:commit_required only in pre-commit
 * phases and INV-MonotonicMatchPhase forbids pending→searching, so a pending
 * announcement before the commit DROPPED the commit message and the CTA never
 * rendered. The pairing announcement IS the commit request.
 *
 * On failure: requeue both players (clearDuel + requeue + notify + log).
 * The duel announcement does NOT depend on the worker — apps/worker/src/events/commands/created.ts
 * handles DuelCreated and sends match:found.
 *
 * The top-level API is unchanged — all existing tests pass without modification.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../infra/interfaces.js';
import { logger, WideEvent } from '../../logger.js';
import { compensate as sagaCompensate } from './create-duel-compensate.js';
import {
  emitDedupRejected,
  errorMsg,
  removeProcessedSafe,
  runDedupGate,
} from './create-duel-saga-idempotency.js';
import { createNotifyCommitStep } from './create-duel-saga-steps.js';

import {
  createRedisSagaEngine,
  createSagaEngine,
  type SagaContext,
  type SagaStep,
} from './saga-step.js';

// ── On-chain inDuel pre-flight check ─────────────────────────────────

function createOnChainInDuelCheckStep(deps: SagaDeps): SagaStep<DuelSagaContext> {
  return {
    name: 'checkOnChainInDuel',
    canRollback: false,
    execute: async (ctx) => {
      if (!deps.onChainDuelCheck) return; // best-effort, not a hard failure
      try {
        const player1InDuel = await deps.onChainDuelCheck(ctx.player1);
        const player2InDuel = await deps.onChainDuelCheck(ctx.player2);
        if (player1InDuel || player2InDuel) {
          throw new PlayerAlreadyInDuelError(
            player1InDuel ? ctx.player1 : ctx.player2,
            player2InDuel ? ctx.player2 : ctx.player1,
          );
        }
      } catch (err) {
        if (err instanceof PlayerAlreadyInDuelError) throw err; // real violation
        // RPC error or other transient: best-effort, log and proceed
        logger.warn('saga:inDuel_check_failed', {
          player1: ctx.player1,
          player2: ctx.player2,
          error: err instanceof Error ? err.message : String(err),
          note: 'continuing without on-chain inDuel check',
        });
      }
    },
  };
}

class PlayerAlreadyInDuelError extends Error {
  constructor(
    public readonly inDuelPlayer: `0x${string}`,
    public readonly otherPlayer: `0x${string}`,
  ) {
    super('Player already in duel');
  }
}

// ── Saga context ──────────────────────────────────────────────────────

export interface DuelSagaContext extends SagaContext {
  player1: `0x${string}`;
  player2: `0x${string}`;
  gameType: GameType;
  tierId: number;
  eventKey?: string;
  redis?: Redis;
  error?: string;
}

// ── SagaDeps interface ────────────────────────────────────────────────

export interface SagaDeps {
  /**
   * Optional pre-flight: reads `vault.inDuel(player)` before the notification.
   *
   * The authority is the vault, not this check: `createDuelFromQueue`
   * requires both players to be escrowed for the same tier and game type.
   * This only avoids a notification that is already doomed. The bot path
   * wires it (bot-saga-deps.buildBotSagaDeps); an RPC error still degrades
   * to warn-and-proceed because the on-chain revert is the real guard.
   */
  readonly onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: {
    notifyPlayers(addresses: `0x${string}`[], msg: Record<string, unknown>): void;
    notifyPlayer(address: `0x${string}`, msg: Record<string, unknown>): boolean;
  };
  readonly bus?: TypedEventBus | { emit(event: string, payload: Record<string, unknown>): void };
  readonly onCompensationRequeue?: (tierId: number, gameType: GameType) => void;
  readonly onRequeuedTimeout?: (
    player: `0x${string}`,
    tierId: number,
    gameType: GameType,
  ) => Promise<void>;
  /**
   * H4 (bot-consent-settlement-fix): the bot's address, when this saga runs
   * on the bot path. Compensation NEVER re-queues the bot — its Redis entry
   * would let the atomic Lua pair it with a fresh human without consent
   * (constitution #8). The human path leaves it unset (undefined = no
   * exclusion, no behavior change).
   */
  readonly botAddress?: string;
  readonly redis?: Redis;
}

export interface SagaOptions {
  readonly eventKey?: string;
}

export {
  generateMatchEventKey,
  resetProcessedEventKeys,
} from './create-duel-saga-idempotency.js';
export { PlayerAlreadyInDuelError };

// ── Top-level saga ───────────────────────────────────────────────────

export async function createDuelSaga(
  match: Readonly<MatchResult>,
  gameType: GameType,
  tierId: number,
  deps: Readonly<SagaDeps>,
  options?: Readonly<SagaOptions>,
): Promise<void> {
  const { player1, player2 } = match;
  const _wideStart = Date.now();

  // Idempotency gate (Redis-first, in-memory fallback) — see idempotency module
  const dedup = await runDedupGate(options?.eventKey, deps.redis, () =>
    emitDedupRejected(player1, gameType, tierId, _wideStart),
  );
  if (dedup.rejected) return;

  // Stryker disable next-line CallExpression: log line; removal alters no behavior
  logger.info('saga:duel:start', { player1, player2, gameType, tierId });

  const steps: SagaStep<DuelSagaContext>[] = [
    createOnChainInDuelCheckStep(deps),
    createNotifyCommitStep(deps),
  ];

  // Durable saga ID — used as the Redis key suffix so a crash can be
  // resumed or compensated by a reader that scans the key space.
  const sagaId = generateUlidBranded();

  const ctx: DuelSagaContext = {
    // Stryker disable next-line UnaryOperator: equivalent — the engine overwrites currentStep with the loop index before any read
    currentStep: -1,
    status: 'running',
    data: {},
    sagaId,
    player1,
    player2,
    gameType,
    tierId,
    eventKey: options?.eventKey,
    redis: deps.redis,
  };

  // Redis-backed persistence with 24 h TTL — a crash leaves a durable
  // record so a restart reader can resume or compensate.
  const engine = deps.redis
    ? createRedisSagaEngine<DuelSagaContext>(steps, ctx, deps.redis, 'cryptoduels:saga:create-duel')
    : createSagaEngine(steps, ctx);

  try {
    await engine;
    new WideEvent('saga:duel:create')
      .add('playerId', player1)
      .add('gameType', gameType)
      .add('tierId', tierId)
      .add('outcome', 'ok')
      .add('step', 'completed')
      .add('latencyMs', Date.now() - _wideStart)
      .info();
    return; // Success — all steps completed
  } catch (err) {
    ctx.error = err instanceof Error ? err.message : String(err);
  }

  // ── Compensation path ──
  try {
    // Remove eventKey from processed set so a retry can proceed
    if (options?.eventKey) {
      await removeProcessedSafe(options.eventKey, deps.redis);
    }

    // Compensate as usual (pre-resolve failures)
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.error('saga:duel:failed', { player1, player2, error: ctx.error });
    const result = await sagaCompensate(match, gameType, tierId, deps, ctx.error);
    // D4.2: saga catch-all emits CompensationEscalation with root error.
    // Emit ONLY when the compensation produced no prior escalation of its own
    // (clearDuelWithRetry and the partial-failure path already emitted) —
    // otherwise the same saga failure would trigger duplicate escalations.
    if (result.p1Cleared && result.p2Cleared && !result.escalated && ctx.error) {
      try {
        // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is handled by the outer catch, same failed-operation outcome
        deps.bus?.emit('CompensationEscalation', {
          player: player1,
          error: ctx.error ?? 'unknown',
          step: 'createDuel_failed',
        });
        // Stryker disable next-line OptionalChaining: equivalent — a bus-undefined crash is handled by the outer catch, same failed-operation outcome
        deps.bus?.emit('CompensationEscalation', {
          player: player2,
          error: ctx.error ?? 'unknown',
          step: 'createDuel_failed',
        });
      } catch (emitErr) {
        // A lost escalation on a funds path is not a log line: re-throw it so
        // the saga's failure handling below treats the whole operation as
        // failed. Both production callers run the saga fire-and-forget, so the
        // error must land in that outer catch (an escape would be an unhandled
        // rejection and crash the worker).
        logger.error('saga:compensation_escalation:emit_failed', {
          player1,
          player2,
          error: errorMsg(emitErr),
          note: 'escalation lost — failing the saga operation',
        });
        throw emitErr;
      }
    }
  } catch (err) {
    // Compensation or escalation emit failed: treat the whole operation as
    // failed and record it on the saga's error channel — the error WideEvent
    // below must carry this, not the root error, so alerting sees the lost
    // escalation on the funds path.
    ctx.error = errorMsg(err);
  }

  // ── Wide event (canonical log line) ─────────────────────────────
  new WideEvent('saga:duel:create')
    .add('playerId', player1)
    .add('gameType', gameType)
    .add('tierId', tierId)
    .add('outcome', 'error')
    .add('errorCode', ctx.error ?? 'compensation_failed')
    .add('step', steps[ctx.currentStep]?.name ?? String(ctx.currentStep))
    .add('latencyMs', Date.now() - _wideStart)
    .error();
}
