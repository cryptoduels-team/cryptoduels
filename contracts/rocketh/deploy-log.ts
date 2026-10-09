/**
 * Structured deploy log — one single-line JSON event, in the platform's shape.
 *
 * WHY this shape: `apps/worker/src/logger.ts` (pino) emits
 * `{ action, level, timestamp, ...context }` with `level` as pino's NUMERIC
 * level (30 = info), and deploy scripts write the SAME shape so one aggregator
 * and one `jq` filter can read worker and deploy logs alike
 * (`jq 'select(.level>=50)'` must select errors in both). A distinct `msg` key
 * or a string level would have been a second convention to learn.
 *
 * WHY not pino here: the `contracts` package has zero runtime dependencies on
 * purpose, and these scripts are short-lived operator CLI output (no async
 * worker thread, no transports, no child loggers to gain). See ADR-0019.
 *
 * @module rocketh/deploy-log
 */

/** Pino's numeric level for `info` — kept numeric so severity filters work. */
export const DEPLOY_LOG_LEVEL_INFO = 30;

/** Extra fields merged into the JSON line. Never put a secret here. */
export interface DeployLogFields {
  readonly [key: string]: unknown;
}

/**
 * Emit one structured JSON line to stderr.
 *
 * `action` is a stable, greppable identifier (e.g. `granted DEFAULT_ADMIN_ROLE`)
 * and `timestamp` is ISO 8601, matching the worker logger so both are queryable
 * with the same filters.
 */
export function deployLog(action: string, fields: DeployLogFields = {}): void {
  console.error(
    JSON.stringify({
      ...fields,
      action,
      level: DEPLOY_LOG_LEVEL_INFO,
      timestamp: new Date().toISOString(),
    }),
  );
}
