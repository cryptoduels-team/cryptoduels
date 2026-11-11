/**
 * Redis SLOWLOG as the worker's "slow query log".
 *
 * The director's rule is "measure before and after"; this is the measurement for
 * the datastore that actually carries the hot path. Redis keeps its own log of
 * commands slower than a threshold, so we do not have to invent one:
 *
 *   - at boot we try to set `slowlog-log-slower-than` (best effort: a managed
 *     Redis may refuse CONFIG — Railway's may — and that must not stop a worker);
 *   - every interval we read the log and emit one structured event per NEW slow
 *     command, so slow commands reach Axiom with their duration and arguments.
 *
 * Reading is bounded by the configured max length and by `maxEntriesPerReport`,
 * and it is wrap-safe: entries are de-duplicated by their monotonic id, so a full
 * SLOWLOG never re-reports old entries.
 *
 * @module infra/redis-slowlog
 */

/** SLOWLOG is measured in microseconds. 10 ms is slow for an in-memory store. */
export const DEFAULT_SLOWLOG_THRESHOLD_MICROS = 10_000;
export const DEFAULT_SLOWLOG_MAX_LEN = 128;
export const DEFAULT_REPORT_INTERVAL_MS = 60_000;
export const DEFAULT_MAX_ENTRIES_PER_REPORT = 10;

export interface SlowlogConfig {
  readonly thresholdMicros: number;
  readonly maxLen: number;
}

type Env = Readonly<Record<string, string | undefined>>;

function readPositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
  return parsed;
}

/**
 * Resolve the SLOWLOG configuration, or `undefined` when disabled.
 *
 * Disabled only when explicitly asked (`REDIS_SLOWLOG_ENABLED=false|0|off`).
 * Invalid numbers fall back to the documented default instead of disabling the
 * signal silently.
 */
export function resolveSlowlogConfig(env: Env): SlowlogConfig | undefined {
  const flag = env.REDIS_SLOWLOG_ENABLED?.trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off') return undefined;
  return {
    thresholdMicros: readPositiveInt(
      env.REDIS_SLOWLOG_THRESHOLD_MICROS,
      DEFAULT_SLOWLOG_THRESHOLD_MICROS,
    ),
    maxLen: readPositiveInt(env.REDIS_SLOWLOG_MAX_LEN, DEFAULT_SLOWLOG_MAX_LEN),
  };
}

/** Minimal Redis surface this module needs; keeps it testable without ioredis. */
export interface SlowlogRedis {
  call(...args: (string | number)[]): Promise<unknown>;
}

export type SlowlogLog = (payload: Record<string, unknown>) => void;

/** One parsed SLOWLOG entry. */
export interface SlowlogEntry {
  readonly id: number;
  readonly timestamp: number;
  readonly durationMicros: number;
  readonly command: string;
  readonly clientAddr: string;
}

/**
 * Longest argument echoed into a log line.
 *
 * A slow command's later arguments are VALUES: session material, serialized
 * state, wallet addresses. Shipping them to a third-party backend turns an
 * observability feature into a data-exposure one, and an unbounded argument
 * turns one slow SET into a multi-kilobyte log line.
 */
export const MAX_LOGGED_ARG_LEN = 60;

/**
 * Command plus its key, never its values.
 *
 * Enough to find the offender (`ZRANGE queue:1000000:0 0 -1`), not enough to
 * leak what it wrote. EVAL is the exception that proves the rule: its second
 * argument is the Lua body, so the key is the third one — logging the script
 * would be noise on every atomic matchmaking script. Truncation is visible so
 * a reader can tell the shape was cut rather than complete.
 */
function describeCommand(args: readonly unknown[]): string {
  const name = String(args[0] ?? '?');
  const keyIndex = /^EVAL/i.test(name) ? 2 : 1;
  const key = args[keyIndex];
  if (key === undefined) return name;
  const text = typeof key === 'string' ? key : String(key);
  return `${name} ${text.length > MAX_LOGGED_ARG_LEN ? `${text.slice(0, MAX_LOGGED_ARG_LEN)}...` : text}`;
}

/**
 * Parse `SLOWLOG GET` output defensively.
 *
 * Redis returns entries as `[id, timestamp, durationMicros, args[], clientAddr,
 * clientName]`. Anything that does not match that shape is skipped: a metrics
 * reader that throws on one malformed row loses the whole poll.
 */
export function parseSlowlogEntries(raw: unknown): readonly SlowlogEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: SlowlogEntry[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [id, timestamp, durationMicros, args, clientAddr] = row as unknown[];
    if (typeof id !== 'number' || typeof timestamp !== 'number') continue;
    if (typeof durationMicros !== 'number' || !Array.isArray(args)) continue;
    const command = describeCommand(args);
    entries.push({
      id,
      timestamp,
      durationMicros,
      command,
      clientAddr: typeof clientAddr === 'string' ? clientAddr : 'unknown',
    });
  }
  return entries;
}

/**
 * Best-effort SLOWLOG configuration. Returns `true` when Redis accepted it.
 *
 * A refusal (NOPERM, unknown command on a managed instance) is reported once and
 * the worker continues: the histogram in `infra/telemetry.ts` still measures the
 * operations we control.
 */
export async function configureSlowlog(
  redis: SlowlogRedis,
  config: SlowlogConfig,
  log: SlowlogLog,
): Promise<boolean> {
  try {
    await redis.call('CONFIG', 'SET', 'slowlog-log-slower-than', String(config.thresholdMicros));
    await redis.call('CONFIG', 'SET', 'slowlog-max-len', String(config.maxLen));
    log({
      action: 'redis:slowlog_configured',
      level: 'info',
      thresholdMicros: config.thresholdMicros,
      maxLen: config.maxLen,
    });
    return true;
  } catch (err) {
    log({
      action: 'redis:slowlog_config_denied',
      level: 'warn',
      error: err instanceof Error ? err.message : String(err),
      hint: 'Managed Redis may forbid CONFIG; op.duration histogram still measures the hot path',
    });
    return false;
  }
}

export interface SlowlogReporter {
  start(): void;
  stop(): void;
  /** One poll. Exposed so the behaviour is testable without timers. */
  poll(): Promise<number>;
}

export interface SlowlogReporterOptions {
  readonly redis: SlowlogRedis;
  readonly config: SlowlogConfig;
  readonly log: SlowlogLog;
  readonly intervalMs?: number;
  readonly maxEntriesPerReport?: number;
}

/**
 * Periodic reporter: emits `redis:slow_command` for every entry newer than the
 * last one reported.
 */
export function createSlowlogReporter(options: SlowlogReporterOptions): SlowlogReporter {
  const { redis, config, log } = options;
  const intervalMs = options.intervalMs ?? DEFAULT_REPORT_INTERVAL_MS;
  const maxEntriesPerReport = options.maxEntriesPerReport ?? DEFAULT_MAX_ENTRIES_PER_REPORT;

  let lastSeenId = Number.POSITIVE_INFINITY;
  let timer: ReturnType<typeof setInterval> | undefined;

  async function poll(): Promise<number> {
    let raw: unknown;
    try {
      raw = await redis.call('SLOWLOG', 'GET', config.maxLen);
    } catch (err) {
      log({
        action: 'redis:slowlog_read_failed',
        level: 'warn',
        error: err instanceof Error ? err.message : String(err),
      });
      return 0;
    }

    const entries = [...parseSlowlogEntries(raw)].sort((a, b) => a.id - b.id);
    // First poll only learns the high-water mark: reporting the backlog that
    // accumulated before this process started would look like a live incident.
    if (lastSeenId === Number.POSITIVE_INFINITY) {
      lastSeenId = entries.length === 0 ? 0 : (entries[entries.length - 1]?.id ?? 0);
      return 0;
    }

    const fresh = entries.filter((entry) => entry.id > lastSeenId);
    if (fresh.length === 0) return 0;

    const reported = fresh.slice(0, maxEntriesPerReport);
    for (const entry of reported) {
      log({
        action: 'redis:slow_command',
        level: 'warn',
        slowlogId: entry.id,
        durationMicros: entry.durationMicros,
        durationMs: Math.round(entry.durationMicros / 100) / 10,
        command: entry.command,
        clientAddr: entry.clientAddr,
      });
    }
    lastSeenId = reported[reported.length - 1]?.id ?? lastSeenId;

    if (fresh.length > reported.length) {
      log({
        action: 'redis:slowlog_backlog',
        level: 'warn',
        notReported: fresh.length - reported.length,
        maxEntriesPerReport,
      });
    }
    return reported.length;
  }

  return {
    start(): void {
      if (timer !== undefined) return;
      timer = setInterval(() => {
        // A rejected poll must surface: an unhandled rejection here is the
        // whole slow-command signal dying without a trace.
        poll().catch((err: unknown) => {
          log({
            action: 'redis:slowlog_poll_failed',
            level: 'warn',
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }, intervalMs);
      // A metrics reader must never hold the process open during shutdown.
      timer.unref?.();
    },
    stop(): void {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
    },
    poll,
  };
}
