/**
 * Irreversible-boundary handler for the duel saga.
 *
 * When a failure happens AFTER resolveDuel succeeded, funds are already
 * on-chain: compensation must NOT run. The saga state is marked
 * failed-needs-manual, the canonical WideEvent is emitted BEFORE any Redis
 * interaction (monitoring cannot depend on Redis being up), and the DLQ
 * enqueue — the only recovery mechanism — propagates its failure so the
 * engine surfaces the double failure.
 */
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { logger, WideEvent } from '../../logger.js';
import { errorMsg } from './create-duel-saga-idempotency.js';
import { DLQ_KEY, type DLQStore, enqueueDLQ } from './dlq.js';
import type { SagaContext } from './saga-step.js';

interface IrreversibleMatch {
  player1: string;
  player2: string;
}

interface IrreversibleDeps {
  redis?: Redis | undefined;
}

interface RedisLike {
  hset(key: string, data: Record<string, string>): Promise<unknown>;
}

/**
 * Handle a failure that crossed the irreversible boundary: mark
 * failed-needs-manual, emit the error wide event, enqueue to DLQ.
 * Throws when the DLQ enqueue itself fails so the engine records the
 * double failure (original error is already logged by the caller).
 */
export async function handleIrreversibleBoundary(
  ctx: DuelSagaIrreversibleContext,
  match: IrreversibleMatch,
  deps: IrreversibleDeps,
  txHash: `0x${string}` | undefined,
  wideStart: number,
): Promise<void> {
  const sagaId = ctx.sagaId ?? `${match.player1}:${match.player2}`;
  logger.error('saga:irreversible_boundary_failure', {
    player1: match.player1,
    player2: match.player2,
    error: ctx.error,
    note: 'Post-resolve failure — skipping compensation, enqueuing DLQ',
  });

  // Mark saga state as failed-needs-manual (best-effort: optional metadata;
  // the DLQ enqueue below is the critical signal and propagates instead).
  ctx.status = 'failed-needs-manual';
  if (deps.redis) {
    try {
      await (deps.redis as unknown as RedisLike).hset(`${DLQ_KEY}:state:${sagaId}`, {
        status: 'failed-needs-manual',
        error: ctx.error ?? '',
      });
    } catch {
      // best-effort: hset is optional metadata; the DLQ enqueue below is the
      // critical signal and propagates its failure instead.
    }
  }

  // Canonical log line FIRST — it must fire even if the DLQ enqueue below
  // throws (monitoring cannot depend on Redis being up).
  // Sentry fatal would be emitted here in production
  new WideEvent('saga:duel:create')
    .add('playerId', match.player1)
    .add('duelId', txHash?.toString())
    .add('gameType', ctx.gameType)
    .add('tierId', ctx.tierId)
    .add('outcome', 'error')
    .add('errorCode', ctx.error ?? 'irreversible_boundary_failure')
    .add('latencyMs', Date.now() - wideStart)
    .error();

  // Enqueue to DLQ for manual resolution (critical: failure propagates)
  try {
    await enqueueDLQ(
      deps.redis as DLQStore,
      sagaId,
      ctx.error ?? 'Post-resolve step failed',
      `step-${ctx.currentStep}`,
      {
        player1: match.player1,
        player2: match.player2,
        gameType: ctx.gameType,
        tierId: ctx.tierId,
      },
      true, // irreversible
    );
  } catch (dlqErr) {
    logger.error('saga:dlq:enqueue_failed', {
      sagaId,
      error: errorMsg(dlqErr),
      note: 'Irreversible failure — DLQ enqueue also failed',
    });
    throw dlqErr instanceof Error ? dlqErr : new Error(String(dlqErr));
  }
}

/** Structural subset of DuelSagaContext this module needs (avoids an import cycle). */
export interface DuelSagaIrreversibleContext {
  sagaId?: string;
  status: string;
  error?: string;
  gameType: GameType;
  tierId: number;
  currentStep: number;
}
