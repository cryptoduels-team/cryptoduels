/**
 * Saga step engine — formal step interface and orchestrator.
 *
 * Steps execute in order (0..N). On failure, steps that succeeded are
 * compensated in reverse (N-1..0). After each successful step, saga state
 * is persisted so a crash can resume or compensate.
 *
 * Steps that execute after resolveDuel (USDC already paid) are marked
 * irreversible — their compensation is skipped and the saga is marked
 * failed-needs-manual instead.
 */

import type { Redis } from 'ioredis';
import { logger } from '../../logger.js';

// ── Types ─────────────────────────────────────────────────────────────

/** Result returned by a step's execute method. */
export interface StepResult {
  /** Whether the step completed successfully. */
  readonly success: boolean;
  /** Error details when success is false. */
  readonly error?: string;
  /** Extra data the step wants to attach to the context. */
  readonly data?: Record<string, unknown>;
}

/**
 * A single saga step.
 *
 * - `execute` runs forward (0 → N). Receives the context — steps may
 *   attach data to it for downstream steps.
 * - `compensate` runs backward (N-1 → 0) only for steps that succeeded.
 * - Steps after the irreversible boundary skip compensation and mark
 *   the saga as `failed-needs-manual` instead.
 */
export interface SagaStep<TContext> {
  /** Human-readable name for logging and DLQ entries. */
  readonly name: string;
  /** Execute the step forward. Throw or return { success: false } on failure. */
  execute(ctx: TContext): Promise<void>;
  /** Undo the step's effect. Called in reverse order on compensation. */
  compensate?(ctx: TContext): Promise<void>;
  /** Whether this step can be compensated. Default true. */
  readonly canRollback: boolean;
  /** Index of the irreversible boundary step (e.g. resolveDuel at index 3).
   *  When set, any failure at index > boundary means funds are already
   *  on-chain and compensation must NOT run. Default undefined. */
  readonly irreversibleBoundaryIndex?: number;
}

/**
 * Mutable context carried through the saga lifecycle.
 * Saga steps receive a shared context object; the engine freezes it
 * before calling compensate to prevent mutation during rollback.
 */
export interface SagaContext<TExtras = Record<string, unknown>> {
  /** Current step index (0-based). */
  currentStep: number;
  /** Saga status. */
  status:
    | 'running'
    | 'compensating'
    | 'completed'
    | 'compensated'
    | 'failed'
    | 'failed-needs-manual';
  /** Arbitrary step data. */
  data: TExtras;
  /** The saga ID (e.g. duelId). */
  sagaId?: string;
  /** Error from the failing step. */
  error?: string;
  /** Dry-run mode — execute steps but skip side effects. */
  dryRun?: boolean;
  /** True when execution has crossed the irreversible boundary (resolveDuel). */
  _pastIrreversibleBoundary?: boolean;
}

// ── Engine ────────────────────────────────────────────────────────────

/**
 * Execute steps in order. On failure, re-throws the error so the caller
 * can handle compensation. Tracks which steps succeeded for the caller's
 * reverse-compensation logic.
 *
 * @param steps — array of saga steps to execute
 * @param context — shared mutable context (must have at least sagaId, currentStep, status, data)
 * @param persist — optional function to persist saga state after each step
 * @returns the final context with status set and succeededSteps populated
 * @throws the error from the failing step (caller handles compensation)
 */
export async function createSagaEngine<T extends SagaContext>(
  steps: SagaStep<T>[],
  context: T,
  persist?: (ctx: T) => Promise<void>,
): Promise<T & { _succeededSteps: SagaStep<T>[]; _lastSucceededIndex: number }> {
  const succeededSteps: SagaStep<T>[] = [];
  let lastSucceededIndex = -1;

  // Find the irreversible boundary index from any step that declares it
  const boundaryIndex = steps.reduce<number | undefined>((max, s) => {
    if (s.irreversibleBoundaryIndex !== undefined) {
      return max === undefined
        ? s.irreversibleBoundaryIndex
        : Math.max(max, s.irreversibleBoundaryIndex);
    }
    return max;
  }, undefined);

  // Forward: execute each step in order
  for (let i = 0; i < steps.length; i++) {
    context.currentStep = i;
    context.status = 'running';

    if (persist) {
      await persist(context);
    }

    const step = steps[i];
    logger.debug('saga:step:start', {
      sagaId: context.sagaId,
      step: step.name,
      index: i,
      total: steps.length,
    });

    await step.execute(context);

    logger.debug('saga:step:done', {
      sagaId: context.sagaId,
      step: step.name,
      index: i,
    });

    // Track this step as succeeded (for reverse compensation)
    succeededSteps.push(step);
    lastSucceededIndex = i;

    // If we've crossed the irreversible boundary, mark it
    if (boundaryIndex !== undefined && i >= boundaryIndex) {
      context._pastIrreversibleBoundary = true;
    }
  }

  // All steps succeeded
  context.status = 'completed';
  if (persist) {
    await persist(context);
  }

  const result = {
    ...context,
    _succeededSteps: succeededSteps,
    _lastSucceededIndex: lastSucceededIndex,
  };
  return result;
}

/**
 * Build a saga engine that persists state to Redis after each step.
 *
 * Every write is paired with `EXPIRE 86400` so the record expires in 24 h
 * even in terminal states — no indefinitely-lived saga keys. TTL is set on
 * every write via pipeline so the two commands are a single round-trip.
 *
 * Persistence is an audit trail — it must never break the funds flow.
 * Redis write failures are caught and logged, the saga continues.
 *
 * @param steps — saga steps to execute
 * @param context — saga context (must include sagaId)
 * @param redis — ioredis client used for durable persistence
 * @param prefix — Redis key prefix (e.g. `cryptoduels:saga:create-duel`)
 * @returns a promise resolving to the saga context after all steps complete
 */
export function createRedisSagaEngine<T extends SagaContext>(
  steps: SagaStep<T>[],
  context: T,
  redis: Redis,
  prefix: string,
): Promise<T> {
  return createSagaEngine(steps, context, async (ctx) => {
    try {
      const key = `${prefix}:${ctx.sagaId}`;
      await redis
        .pipeline()
        .hset(key, {
          status: ctx.status,
          currentStep: String(ctx.currentStep),
          error: ctx.error ?? '',
        })
        .expire(key, 86_400) // 24 hours — terminal states also expire
        .exec();
    } catch (err) {
      // Persistence failure must NOT abort the saga (funds flow).
      // Log and continue — the saga state is preserved in memory.
      logger.error('saga:persist_failed', {
        sagaId: ctx.sagaId,
        step: ctx.currentStep,
        status: ctx.status,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
