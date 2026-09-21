/**
 * Structured JSON logger.
 *
 * Format: { action, timestamp, ...context }
 * All critical operations (deposits, withdrawals, duel creation/resolution,
 * operator tx, fee collection) MUST be logged per AGENTS.md conventions.
 *
 * Optional `WORKER_LOG_FILE` env: when set, every log line is ALSO appended
 * to that file (in addition to stdout/stderr). This exists for integration
 * test diagnostics where Playwright's `globalSetup` does NOT reliably
 * forward the worker child's stdout to the test reporter (engram #1707).
 *
 * Security hardening (engram #1707 adversarial review):
 *   - Path containment: the resolved path MUST be inside `process.cwd()` or
 *     `os.tmpdir()`. Anything else is rejected with a one-time warn. Prevents
 *     env-injection attacks that would redirect appends to system files.
 *   - Boot probe: if the path is accepted but the first write fails (disk
 *     full, permission denied), the tee is disabled and the operator is
 *     warned once. Silent never-writing is worse than visible failure.
 *   - Default OFF in production. The env is set only by `.env.integration`.
 */

import { appendFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { bigIntReplacer } from '@cryptoduels/shared/src/lib/bigint-json.js';
import { getEnvContext } from '@cryptoduels/shared/src/lib/env-context.js';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

interface LogEntry {
  readonly action: string;
  readonly level: LogLevel;
  readonly timestamp: string;
  readonly [key: string]: unknown;
}

const PATH_SEP = process.platform === 'win32' ? '\\' : '/';

function isInsideRoot(target: string, root: string): boolean {
  if (target === root) return true;
  const rootWithSep = root.endsWith(PATH_SEP) ? root : root + PATH_SEP;
  return target.startsWith(rootWithSep);
}

/**
 * Resolve and validate `WORKER_LOG_FILE`. Returns the absolute path if the
 * env is set, resolves inside an allowed root (cwd or tmpdir), AND a probe
 * write succeeds. Returns undefined otherwise (with a one-time warn).
 *
 * Runs once at module load. Env changes mid-process don't retarget the tee.
 */
function resolveLogFilePath(): string | undefined {
  const raw = process.env.WORKER_LOG_FILE?.trim();
  if (!raw) return undefined;

  const resolved = resolve(raw);
  const cwd = resolve(process.cwd());
  const tmp = resolve(tmpdir());

  if (!isInsideRoot(resolved, cwd) && !isInsideRoot(resolved, tmp)) {
    console.warn(
      JSON.stringify({
        action: 'logger:worker_log_file_rejected',
        level: 'warn',
        timestamp: new Date().toISOString(),
        reason: 'path_outside_safe_roots',
      }),
    );
    return undefined;
  }

  // Stat-based probe: catches the "path is a directory" case that
  // `appendFileSync('', 'utf8')` silently no-ops on Windows. Combine with
  // a write probe to catch permission errors and read-only filesystems.
  try {
    const stats = statSync(resolved, { throwIfNoEntry: false });
    if (stats?.isDirectory()) {
      console.warn(
        JSON.stringify({
          action: 'logger:worker_log_file_probe_failed',
          level: 'warn',
          timestamp: new Date().toISOString(),
          reason: 'path_is_directory',
        }),
      );
      return undefined;
    }
    // File doesn't exist yet (stats undefined) OR is a regular file — both
    // are OK; appendFileSync will create or extend. The write probe below
    // catches permission denied, read-only mount, etc.
    appendFileSync(resolved, '', 'utf8');
  } catch (err) {
    console.warn(
      JSON.stringify({
        action: 'logger:worker_log_file_probe_failed',
        level: 'warn',
        timestamp: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return undefined;
  }

  return resolved;
}

const LOG_FILE_PATH = resolveLogFilePath();

/**
 * Resolve `WORKER_LOG_LEVEL` env var. Supports: info, warn, error, debug, off.
 * Defaults to 'info' (all levels). When 'off', all logging is suppressed.
 */
const LOG_LEVEL = (process.env.WORKER_LOG_LEVEL?.toLowerCase() ?? 'info') as LogLevel | 'off';

function shouldEmit(level: LogLevel): boolean {
  if (LOG_LEVEL === 'off') return false;
  const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
  return levels.indexOf(level) >= levels.indexOf(LOG_LEVEL);
}

function teeToFile(line: string): void {
  if (!LOG_FILE_PATH) return;
  try {
    appendFileSync(LOG_FILE_PATH, `${line}\n`, 'utf8');
  } catch {
    // Silently degrade per-line — the probe at boot already validated the
    // path, so a runtime failure here is transient (disk full mid-run, etc.)
    // and we never crash the worker over a diagnostic file.
  }
}

// ── Environment context (read-once, frozen) ──────────────────────────

const envCtx = getEnvContext();

/**
 * JSON.stringify cannot serialise `bigint` natively — it throws
 * "Do not know how to serialize a BigInt". CryptoDuels routinely logs
 * `duelId` (bigint, on-chain identifier), `startedAtNs` (bigint via
 * `process.hrtime.bigint()`), gas units, and balances. Pre-existing escapes
 * from unit tests because Vitest mocks `logger` and skips this serialiser.
 * Live Saigon E2E surfaces the throw — the pong-game-init flow has been
 * hitting this and silently rolling back since P2. AGENTS.md mandates
 * "BigInt → string in JSON serialization". Centralised here so every
 * `logger.info / warn / error / debug` is safe regardless of caller.
 */

function emit(level: LogLevel, action: string, details?: Record<string, unknown>): void {
  if (!shouldEmit(level)) return;
  const entry: LogEntry = {
    action,
    level,
    timestamp: new Date().toISOString(),
    ...details,
    ...envCtx,
  };

  const line = JSON.stringify(entry, bigIntReplacer);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
  teeToFile(line);
}

export const logger = {
  info: (action: string, details?: Record<string, unknown>) => emit('info', action, details),
  warn: (action: string, details?: Record<string, unknown>) => emit('warn', action, details),
  error: (action: string, details?: Record<string, unknown>) => emit('error', action, details),
  debug: (action: string, details?: Record<string, unknown>) => emit('debug', action, details),
} as const;

// ── Wide event builder ─────────────────────────────────────────────────

/**
 * Accumulate fields for a single structured log line.
 *
 * Usage:
 *   const e = new WideEvent('fund:deposit')
 *     .add('playerId', addr)
 *     .add('amount', amount)
 *     .add('txHash', hash)
 *     .emit('info');
 *
 * This pattern ensures ONE line per operation (wide event / canonical log line),
 * as mandated by logging-best-practices. The helper makes it ergonomic to
 * build a complete event without repeating `logger.info('action', { ... })`.
 */
export class WideEvent {
  private readonly fields: Record<string, unknown> = {};

  constructor(private readonly action: string) {}

  add(key: string, value: unknown): this {
    this.fields[key] = value;
    return this;
  }

  /** Emit the accumulated fields with the given log level. */
  emit(level: LogLevel): void {
    emit(level, this.action, this.fields);
  }

  /** Convenience: emit at debug level. */
  debug(): void {
    this.emit('debug');
  }

  /** Convenience: emit at info level. */
  info(): void {
    this.emit('info');
  }

  /** Convenience: emit at warn level. */
  warn(): void {
    this.emit('warn');
  }

  /** Convenience: emit at error level. */
  error(): void {
    this.emit('error');
  }
}
