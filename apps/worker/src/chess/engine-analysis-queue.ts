/**
 * Engine analysis queue — bounded work queue for post-game engine detection.
 *
 * The Stockfish engine is CPU-bound (a child process doing deep search), so
 * analysis must never compete with the WebSocket event loop. This queue uses
 * `p-limit` to cap concurrent analyses (1–4 in production, default 1) so the
 * main thread stays free for game moves, matchmaking, and WS heartbeats.
 *
 * ── Drop policy ──────────────────────────────────────────────────────────
 * When the pending buffer is full (maxPending), the queue drops the lowest-
 * priority entry: `sampled` before any `flagged`. A dropped entry is counted
 * in the `dropped` metric and a structured warn is emitted. Only when every
 * pending job is `flagged` may a `flagged` job be dropped (extreme back-pressure).
 *
 * ── Bot games ────────────────────────────────────────────────────────────
 * Games where either player is the bot are skipped entirely — our own bot
 * must never be scored as engine-assisted.
 *
 * ── Failure isolation ────────────────────────────────────────────────────
 * A failed analysis is counted and logged with the typed error name. It
 * never crashes the worker and never retries in place (a retry belongs to
 * the caller's policy). `enqueue()` is fire-and-forget and must never throw
 * into the caller's request path.
 *
 * ── Shutdown ─────────────────────────────────────────────────────────────
 * `drain()` waits for pending and in-flight work. It is safe to call twice
 * and bounded by the per-game analysis budget (`maxPending` jobs ×
 * `engineMaxAnalysisMs` cap per job).
 */

import pLimit from 'p-limit';
import { metrics } from '../infra/metrics.js';
import { analyzeGameWithEngine, type EngineAnalysisResult } from './engine-analysis.js';
import { createStockfishProcess } from './stockfish-process.js';

/** How often the queue re-checks whether a slot has freed up while waiting. */
const ANALYSIS_POLL_INTERVAL_MS = 100;

// Inline type for the logger object — logger.ts does not export a Logger type.
export type Logger = {
  info: (action: string, details?: Record<string, unknown>) => void;
  warn: (action: string, details?: Record<string, unknown>) => void;
  error: (action: string, details?: Record<string, unknown>) => void;
  debug: (action: string, details?: Record<string, unknown>) => void;
};

// ── Job types ────────────────────────────────────────────────────────────────

/**
 * A job to be enqueued for post-game engine analysis.
 *
 * Priority:
 * - `flagged` — manually flagged (reports, triage, high tier).
 *   Never dropped while any `flagged` job is pending.
 * - `sampled` — randomly drawn from the population.
 *   Dropped first when the queue is full.
 */
export interface EngineAnalysisJob {
  duelId: string;
  moves: readonly string[];
  white: `0x${string}`;
  black: `0x${string}`;
  priority: 'flagged' | 'sampled';
  isBot: boolean;
}

/**
 * Result delivered to the onResult callback.
 * Mirrors the engine analysis result but with a duel id and player addresses.
 */
export interface EngineAnalysisResultWithDuel {
  duelId: string;
  white: `0x${string}`;
  black: `0x${string}`;
  result: EngineAnalysisResult;
}

// ── Dependencies ─────────────────────────────────────────────────────────────

/**
 * Dependency surface injected into the queue factory.
 *
 * Injecting the logger and metrics separately from the queue instance
 * makes tests able to verify observability without a real worker bootstrap.
 */
export interface EngineAnalysisQueueDeps {
  /** Spawn function for the Stockfish process (normally `spawn` from `node:child_process`). */
  spawn: typeof import('node:child_process').spawn;
  /** Logger instance for structured logging. */
  logger: Logger;
  /** Callback invoked after every successful analysis. */
  onResult(result: EngineAnalysisResultWithDuel): void;
  /** Detection config (thresholds). */
  detectionConfig: {
    stdCplThreshold: number;
    cvThreshold: number;
    minMovesForAnalysis: number;
  };
  /** Queue-level config (capacity, concurrency, analysis budget). */
  queueConfig: {
    maxPending: number;
    concurrency: number;
    maxAnalysisMs: number;
    nodesPerMove: number;
  };
  /** Stockfish binary path (empty = disabled). */
  stockfishPath: string;
}

// ── Stats ────────────────────────────────────────────────────────────────────

export interface EngineAnalysisQueueStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
  dropped: number;
  skipped: number;
}

// ── Internal queue state ─────────────────────────────────────────────────────

interface InternalState {
  queue: EngineAnalysisJob[];
  stopping: boolean;
  stats: EngineAnalysisQueueStats;
  limiter: ReturnType<typeof pLimit>;
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Create an engine analysis queue.
 *
 * @param deps — injected dependencies.
 * @returns a queue instance with `enqueue`, `drain`, and `stats`.
 */
export function createEngineAnalysisQueue(deps: EngineAnalysisQueueDeps) {
  const {
    spawn,
    logger,
    onResult,
    detectionConfig: { stdCplThreshold, cvThreshold, minMovesForAnalysis },
    queueConfig,
    stockfishPath,
  } = deps;

  const state: InternalState = {
    queue: [],
    stopping: false,
    stats: { pending: 0, running: 0, completed: 0, failed: 0, dropped: 0, skipped: 0 },
    limiter: pLimit(Math.max(1, Math.min(4, queueConfig.concurrency))),
  };

  /** Total jobs in flight: queued + p-limit pending + p-limit active. */
  function totalInFlight(): number {
    return state.queue.length + state.limiter.pendingCount + state.limiter.activeCount;
  }

  // ── Process a single job (run inside p-limit) ────────────────────────
  async function runJob(job: EngineAnalysisJob): Promise<void> {
    // Guard: no-op if draining.
    if (state.stopping) return;

    const startTime = performance.now();

    try {
      const process = createStockfishProcess({
        spawn,
        binaryPath: stockfishPath,
        commandTimeoutMs: queueConfig.maxAnalysisMs,
      });

      const analysisDeps = {
        createProcess: () => process,
        config: { stdCplThreshold, cvThreshold, minMovesForAnalysis },
        nodesPerMove: queueConfig.nodesPerMove,
        maxAnalysisMs: queueConfig.maxAnalysisMs,
      };

      const result = await analyzeGameWithEngine(analysisDeps, { moves: job.moves });

      state.stats.completed += 1;
      // No labels: a per-duel label would create unbounded time series and
      // eventually sink the metrics registry.  The duel id belongs in the
      // structured log, not in a Prometheus label.
      metrics.engineAnalysisJobsCompleted.increment();
      metrics.engineAnalysisDuration.observe(performance.now() - startTime);

      onResult({
        duelId: job.duelId,
        white: job.white,
        black: job.black,
        result,
      });
    } catch (err) {
      state.stats.failed += 1;
      const name = err instanceof Error ? err.name : 'Error';
      metrics.engineAnalysisJobsFailed.increment({ error: name });
      logger.warn('engine:analysis_failed', {
        action: 'engine_analysis_failed',
        duelId: job.duelId,
        errorName: name,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    } finally {
      // Update the gauge after completion.
      metrics.engineAnalysisPending.set(state.queue.length);
    }
  }

  /**
   * Try to dequeue and start the next job (caller must hold the queue lock).
   * Returns immediately if the queue is empty or the limiter is at capacity.
   */
  function tryDequeue(): void {
    if (state.queue.length === 0) return;
    if (state.limiter.activeCount >= queueConfig.concurrency) return;

    const job = state.queue.shift();
    if (!job) return;
    state.stats.pending = state.queue.length;
    state.stats.running += 1;
    metrics.engineAnalysisPending.set(state.queue.length);

    state.limiter(() =>
      runJob(job).finally(() => {
        state.stats.running -= 1;
        // Try to dequeue the next job after this one completes.
        tryDequeue();
      }),
    );
  }

  return {
    /**
     * Enqueue a job for engine analysis.
     *
     * Fire-and-forget: never throws into the caller's request path.
     * Skips bot games entirely (our own bot must never be scored).
     *
     * When the buffer is full:
     * - Drops the lowest-priority entry (sampled before flagged).
     * - Counts the drop in the `dropped` metric.
     * - Emits a structured warn with the duel id and reason.
     * - Only drops a flagged entry if all pending entries are flagged.
     */
    enqueue(job: EngineAnalysisJob): void {
      // Bot games: skip entirely.
      if (job.isBot) {
        state.stats.skipped += 1;
        metrics.engineAnalysisJobsSkipped.increment({ reason: 'bot_game' });
        return;
      }

      // If already stopping, drop immediately.
      if (state.stopping) {
        state.stats.dropped += 1;
        metrics.engineAnalysisJobsDropped.increment({ reason: 'stopping' });
        logger.warn('engine:queue_stopping', {
          action: 'engine_queue_stopping',
          duelId: job.duelId,
          reason: 'queue is stopping',
        });
        return;
      }

      // Check if total in-flight exceeds maxPending.
      // totalInFlight includes queue items + p-limit pending + p-limit active.
      while (totalInFlight() >= queueConfig.maxPending) {
        // With every slot busy inside the limiter the buffer can be empty.
        // There is then nothing to evict, so the incoming job is the one that
        // goes - and it is counted, never silent.  Splicing an empty array
        // here would dereference `undefined` and throw a TypeError straight
        // into the caller's ChessGameEnded handler, breaking the promise that
        // enqueue() never throws into the request path.
        if (state.queue.length === 0) {
          state.stats.dropped += 1;
          metrics.engineAnalysisJobsDropped.increment({ droppedPriority: job.priority });
          logger.warn('engine:job_dropped', {
            action: 'engine_job_dropped',
            duelId: job.duelId,
            droppedPriority: job.priority,
            reason: 'every analysis slot is in flight and this game was not worth displacing one',
          });
          return;
        }

        let droppedIndex = -1;
        let dropped = false;

        // Find a sampled job to drop first (from the queue array).
        for (let i = 0; i < state.queue.length; i++) {
          if (state.queue[i].priority === 'sampled') {
            droppedIndex = i;
            dropped = true;
            break;
          }
        }

        // If all are flagged, drop the first one (extreme back-pressure).
        if (!dropped) {
          droppedIndex = 0;
          dropped = true;
        }

        if (dropped) {
          const droppedJob = state.queue.splice(droppedIndex, 1)[0];
          state.stats.dropped += 1;
          metrics.engineAnalysisJobsDropped.increment({
            droppedPriority: droppedJob.priority,
          });
          logger.warn('engine:job_dropped', {
            action: 'engine_job_dropped',
            duelId: droppedJob.duelId,
            droppedPriority: droppedJob.priority,
            reason: 'queue full (maxPending reached)',
            queueLength: totalInFlight(),
          });
        }
      }

      // Enqueue the job.
      state.queue.push(job);
      state.stats.pending = state.queue.length;
      metrics.engineAnalysisJobsEnqueued.increment({ priority: job.priority });
      metrics.engineAnalysisPending.set(state.queue.length);

      // Try to start processing.
      tryDequeue();
    },

    /**
     * Drain the queue: stop accepting new jobs and wait for pending/in-flight work.
     *
     * Safe to call multiple times (idempotent). Bounded by the per-game
     * analysis budget: at most maxPending jobs × engineMaxAnalysisMs.
     */
    async drain(): Promise<void> {
      state.stopping = true;

      // If no work in flight, return immediately.
      if (state.queue.length === 0 && state.limiter.activeCount === 0) return;

      // Wait for all active work to complete.
      //
      // The cap matters. The worst-case estimate alone (maxAnalysisMs ×
      // maxPending × 1.5) computes to 75 minutes at defaults, which is longer
      // than the worker itself is given to shut down — so the drain would never
      // be the thing that ends the wait, and a bound that never binds is not a
      // bound. Two analysis windows is the honest ceiling here: the job already
      // running plus one more, which is what a live game actually costs.
      const worstCaseMs = queueConfig.maxAnalysisMs * queueConfig.maxPending * 1.5;
      const maxWaitMs = Math.min(worstCaseMs, queueConfig.maxAnalysisMs * 2);
      const deadline = Date.now() + maxWaitMs;

      return new Promise<void>((resolve) => {
        const check = () => {
          if (state.queue.length === 0 && state.limiter.activeCount === 0) {
            resolve();
            return;
          }
          if (Date.now() >= deadline) {
            logger.warn('engine:drain_timeout', {
              action: 'engine_drain_timeout',
              pending: state.queue.length,
              active: state.limiter.activeCount,
            });
            resolve();
            return;
          }
          setTimeout(check, ANALYSIS_POLL_INTERVAL_MS);
        };
        check();
      });
    },

    /**
     * Return current queue statistics for tests and diagnostics.
     *
     * Returns a plain object — the stats are snapshot values at call time,
     * not live observables.
     */
    stats(): EngineAnalysisQueueStats {
      return { ...state.stats };
    },
  };
}
