/**
 * P-BX collusion report — the human-decision feed.
 *
 * PUB-BW (PokerStars statute, R21.1) is software detection; PUB-BX is what
 * happens next: "provide a recommendation for its resolution to a second
 * agent... a third to create a majority decision". This module is the
 * recommendation step: it reads the detector's evidence and emits ONE
 * structured `collusion:report` log with the top repeated pairs. The ops
 * inbox (Axiom alert on the action) routes it to a human; the code never
 * bans, never blocks, never touches funds.
 *
 * Designed off the hot path: a periodic interval, created via
 * `startCollusionReporting(deps)`, returns a stop() — the bootstrap owns
 * the lifecycle like every other background service.
 */

import { logger } from '../logger.js';
import type { CollusionDetector } from './collusion-detector.js';

/** How many pairs make it into one report. Reviews are human work: keep it small. */
export const COLLUSION_REPORT_TOP_N = 10;

export interface CollusionReportDeps {
  readonly detector: CollusionDetector;
  /** Redundant with detector.detect(now) — injected so tests control the clock. */
  readonly now?: () => number;
}

/** Build the report payload. Pure (no logging) so tests assert the data. */
export function buildCollusionReport(
  deps: CollusionReportDeps,
): { action: 'collusion:report'; topPairs: unknown[]; totalObservations: number } & Record<
  string,
  unknown
> {
  const now = deps.now?.() ?? Date.now();
  const { topPairs, totalObservations } = deps.detector.detect(now);
  return {
    action: 'collusion:report',
    topPairs: topPairs.slice(0, COLLUSION_REPORT_TOP_N),
    totalObservations,
    // Review contract (P-BX): this payload RECOMMENDS review; a human owns
    // every next step. Stated in the payload itself so the log line is
    // self-describing in Axiom but never machine-actioned downstream.
    recommendation: 'manual-review',
  };
}

/** Emit one report (logging is the delivery; Axiom alerts on the action).
 *
 * An empty report is NOT emitted: the Axiom monitor fires on the action count
 * (above 0), so a daily empty heartbeat would cry wolf — the exact pattern the
 * `duels-expiring` monitor's `why` documents. A quiet interval means "running,
 * nothing flagged", matching docs/runbooks/collusion-review.md.
 */
export function emitCollusionReport(deps: CollusionReportDeps): void {
  try {
    const payload = buildCollusionReport(deps);
    if (payload.topPairs.length === 0) return; // empty = silent (see docstring)
    // Stryker disable next-line CallExpression: logging-only — the payload IS
    // the feature; removal alters no return value (void) but kills the P-BX feed.
    logger.info('collusion:report', payload);
  } catch (err) {
    // Stryker disable next-line CallExpression: logging-only wrapper error path
    logger.warn('collusion:report_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface CollusionReporterHandle {
  stop(): void;
}

/**
 * Report interval default: 24 h — reviews are human work, not polling. The
 * bootstrap imports this constant so the ops docs and the schema in Axiom
 * cite one number.
 */
export const COLLUSION_REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Periodic reporter. Interval from env or default (24 h — reviews are not polling work). */
export function startCollusionReporting(
  deps: CollusionReportDeps,
  intervalMs: number,
): CollusionReporterHandle {
  const timer = setInterval(() => emitCollusionReport(deps), intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
