/**
 * Engine detection wiring — bridges ChessGameEnded events to the analysis queue.
 *
 * This module is the single policy point for the "flagged vs sampled" decision:
 * it receives a ChessGameEnded event payload and decides whether to enqueue the
 * game for engine analysis as `flagged` or `sampled`.
 *
 * When a game is flagged (by an injected predicate — reports, triage, high tier),
 * the game is always enqueued with `priority: 'flagged'`. Otherwise, the game is
 * enqueued as `sampled` only when a uniform random draw (0..99) falls within
 * `samplePercent`. The sampling policy is a uniform per-game sample over the
 * whole population — never an every-Nth-game pattern — because a fixed stride
 * is predictable and can be gamed by a cheater who controls timing.
 *
 * The random draw is injectable via the `random` dep (defaulting to `Math.random`)
 * so that production auditing and deterministic testing are possible.
 *
 * Calibration (shadow) mode:
 * When `engineCalibrationMode` is true, detected engine-suspected sides are only
 * recorded as a bounded signal metric and logged — no anti-cheat score is ever
 * updated.  The default (true) means that enabling detection alone never affects
 * a player.  Calibration-pending thresholds are explicitly called out in every
 * log line emitted by this module.
 *
 * When calibration mode is OFF, the existing behaviour applies: +3 per suspected
 * side is written to the anti-cheat score store (delta convention from
 * anti-cheat-multigame.test.ts).
 *
 * The analysis is fire-and-forget relative to the event bus: the ChessGameEnded
 * handler never awaits the analysis, so the duel resolution is never blocked.
 *
 * ── Flagging signal ───────────────────────────────────────────────────────
 * No flagging signal currently exists in the codebase. The `isFlagged`
 * predicate is injected with a default that returns false. Callers who have
 * a real flagging signal (reports, triage, high tier) should override it.
 * This keeps the policy in one place and makes it trivial to plug in a
 * signal later without touching the queue or the event bus.
 */

import { spawn } from 'node:child_process';

import type { Config } from '../config.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { metrics } from '../infra/metrics.js';
import { logger } from '../logger.js';
import { getAntiCheatStore } from './anti-cheat-multigame.js';
import type { EngineAnalysisResultWithDuel } from './engine-analysis-queue.js';
import { createEngineAnalysisQueue } from './engine-analysis-queue.js';

// ── Flagging predicate ───────────────────────────────────────────────────────

/**
 * Predicate that decides whether a game should be enqueued as `flagged`.
 *
 * Default implementation: no games are flagged (returns false). Callers
 * should override this with their own logic (reports, triage, high tier, etc.)
 * when they have a real flagging signal.
 */
export type IsFlaggedPredicate = (args: {
  duelId: bigint;
  whiteAddress: `0x${string}`;
  blackAddress: `0x${string}`;
  reason: string;
}) => boolean;

/** Default: no games are flagged. Override with real logic. */
const DEFAULT_FLAGGED_PREDICATE: IsFlaggedPredicate = () => false;

// ── Wiring config ────────────────────────────────────────────────────────────

interface WiringDeps {
  config: Config;
  bus: TypedEventBus;
  /** Override the default "never flagged" predicate. */
  isFlagged?: IsFlaggedPredicate;
  /**
   * Uniform random generator returning [0, 1). Defaults to `Math.random`.
   * Inject this in tests for deterministic sampling.
   */
  random?: () => number;
}

/**
 * Wire engine detection to the event bus.
 *
 * Returns a drain function that can be called during shutdown to wait for
 * in-flight analyses to complete.
 */
export function wireEngineDetection(deps: WiringDeps): { drain(): Promise<void> } {
  const { config, bus, isFlagged = DEFAULT_FLAGGED_PREDICATE, random = Math.random } = deps;

  // Early return: detection disabled.
  if (!config.engineDetectionEnabled || !config.stockfishPath) {
    logger.debug('engine:detection_disabled', {
      action: 'engine_detection_disabled',
      reason: !config.engineDetectionEnabled
        ? 'ENGINE_DETECTION_ENABLED is false'
        : 'STOCKFISH_PATH is empty',
      calibrationMode: config.engineCalibrationMode ? 'ON (shadow)' : 'OFF',
    });
    return { drain: async () => {} };
  }

  // Startup audit: announce detection + calibration state in one line so an
  // operator never has to read code to know if a deployment can affect a player.
  logger.info('engine:detection_startup_audit', {
    action: 'engine_detection_startup_audit',
    detectionEnabled: true,
    calibrationMode: config.engineCalibrationMode ? 'ON (shadow)' : 'OFF',
    stdCplThreshold: config.engineStdCplThreshold,
    cvThreshold: config.engineCvThreshold,
    thresholdsCalibrationPending: config.engineCalibrationMode,
  });

  // Detection config derived from the calibrated thresholds.
  const detectionConfig = {
    stdCplThreshold: config.engineStdCplThreshold,
    cvThreshold: config.engineCvThreshold,
    minMovesForAnalysis: config.engineMinMoves,
  };

  // Queue config.
  const queueConfig = {
    maxPending: config.engineQueueMaxPending,
    concurrency: config.engineAnalysisConcurrency,
    maxAnalysisMs: config.engineMaxAnalysisMs,
    nodesPerMove: config.engineNodesPerMove,
  };

  // ── Create the queue ────────────────────────────────────────────────
  const queue = createEngineAnalysisQueue({
    spawn,
    logger,
    onResult,
    detectionConfig,
    queueConfig,
    stockfishPath: config.stockfishPath,
  });

  // ── onResult: apply anti-cheat delta or record calibration signal ──
  function onResult(result: EngineAnalysisResultWithDuel): void {
    const whiteSuspected = result.result.verdictBySide.white.engineSuspected;
    const blackSuspected = result.result.verdictBySide.black.engineSuspected;

    // Skip if neither side is suspected (no signal to record or delta to apply).
    if (!whiteSuspected && !blackSuspected) return;

    if (config.engineCalibrationMode) {
      // Calibration mode ON: record signal only, never write to any store.
      if (whiteSuspected) {
        recordCalibrationSignal(
          result.white,
          result.result.verdictBySide.white.reasons,
          result.duelId,
          'white',
        );
      }
      if (blackSuspected) {
        recordCalibrationSignal(
          result.black,
          result.result.verdictBySide.black.reasons,
          result.duelId,
          'black',
        );
      }
      return;
    }

    // Calibration mode OFF: apply +3 per suspected side (existing behaviour).
    if (whiteSuspected) {
      applyAntiCheatSignal(result.white, result.duelId);
    }
    if (blackSuspected) {
      applyAntiCheatSignal(result.black, result.duelId);
    }
  }

  /**
   * Record a calibration-mode signal. In shadow mode we never touch the
   * anti-cheat store — only emit a bounded metric and a structured log.
   *
   * Bounded labels: `side` (white|black), `reasons` (reason codes joined).
   * Never emits: duelId, wallet address, or move data.
   */
  function recordCalibrationSignal(
    _wallet: `0x${string}`,
    reasons: readonly string[],
    duelId: string,
    side: 'white' | 'black',
  ): void {
    // _wallet is accepted but never emitted: calibration mode never writes
    // wallet data to metrics or logs (privacy by design).
    // Only bounded labels here.  The reason strings carry measured numbers
    // ("CV 0.1234 < threshold 0.2000"), so using them as a label would mint a
    // new time series for nearly every game and grow the registry without
    // limit.  The reason detail belongs in the log line below, where high
    // cardinality is expected and cheap to query.
    metrics.engineCalibrationSignals.increment({ side });

    logger.info('engine:calibration_signal_collected', {
      action: 'engine_calibration_signal_collected',
      duelId,
      side,
      reasons,
      note: 'Shadow mode — no score written. Thresholds are calibration-pending.',
    });
  }

  /**
   * Apply the anti-cheat suspect signal for a side (calibration mode OFF).
   *
   * The existing convention (anti-cheat-multigame.test.ts) uses:
   * - +3 for a suspect game
   * - -0.5 for a normal game
   *
   * A human decides enforcement. Never ban, never enforce, never mutate
   * player state beyond the existing score.
   */
  function applyAntiCheatSignal(wallet: `0x${string}`, duelId: string): void {
    const store = getAntiCheatStore();
    store
      .update(wallet, 3)
      .then(() => {
        // Check threshold after update.
        return store.checkThreshold(wallet);
      })
      .then((threshold) => {
        if (threshold.flagged) {
          logger.warn('engine:suspect_threshold_reached', {
            action: 'engine_suspect_threshold_reached',
            duelId,
            wallet,
            total: `${threshold.flagged ? 'flagged' : threshold.restricted ? 'restricted' : 'ok'}`,
            hint: 'A human must decide enforcement — never auto-ban.',
          });
        } else {
          logger.info('engine:suspect_signal_applied', {
            action: 'engine_suspect_signal_applied',
            duelId,
            wallet,
          });
        }
      })
      .catch((err) => {
        logger.error('engine:anticheat_update_failed', {
          action: 'engine_anticheat_update_failed',
          duelId,
          wallet,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  // ── Sample decision: random draw over the whole population ──────────
  function shouldSample(isFlaggedResult: boolean): boolean {
    if (isFlaggedResult) return true;
    // Uniform random draw: each game has a `samplePercent` chance of being sampled.
    // The random generator is injectable (defaults to Math.random) so that
    // production auditing and deterministic testing are possible.
    return Math.floor(random() * 100) < config.engineSamplePercent;
  }

  // ── Subscribe to ChessGameEnded ─────────────────────────────────────
  // Non-blocking: the handler returns immediately without awaiting
  // anything. The queue is fire-and-forget.
  bus.on('ChessGameEnded', (payload) => {
    // Skip bot games entirely — our own bot must never be scored.
    if (payload.isBot) {
      metrics.engineAnalysisJobsSkipped.increment({ reason: 'bot_game' });
      return;
    }

    // Decide flagged vs sampled.
    const isFlaggedResult = isFlagged({
      duelId: payload.duelId,
      whiteAddress: payload.whiteAddress,
      blackAddress: payload.blackAddress,
      reason: payload.reason,
    });

    const priority = isFlaggedResult ? 'flagged' : 'sampled';
    const enqueue = shouldSample(isFlaggedResult);

    if (!enqueue) return;

    // The queue owns its own metrics: counting an enqueue here as well would
    // double every record and make the dashboard lie.
    queue.enqueue({
      duelId: payload.duelId.toString(),
      moves: payload.replayLog.map((entry) => entry.move),
      white: payload.whiteAddress,
      black: payload.blackAddress,
      priority,
      isBot: false,
    });
  });

  logger.info('engine:wiring_started', {
    action: 'engine_wiring_started',
    concurrency: queueConfig.concurrency,
    maxPending: queueConfig.maxPending,
  });

  return {
    async drain(): Promise<void> {
      await queue.drain();
    },
  };
}
