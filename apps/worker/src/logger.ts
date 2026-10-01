/**
 * Structured JSON logger backed by pino.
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
 *
 * Redaction strategy (ADR-0012):
 *   Two-layer redaction: pino's `redact` option handles well-known exact key
 *   paths (siweNonce, token, apiKey) at the serialization layer. The
 *   `redactDeep` function (W1.3) remains exported at the logger boundary as a
 *   second pass — it uses substring-based matching on compound key names
 *   (playerSignature, outerMessageSignature, etc.) that pino's path-based
 *   redaction cannot express. Both layers use the same `[REDACTED]` censor,
 *   so overlapping redaction is idempotent. Tests import redactDeep
 *   independently for unit coverage (slow-redact only does exact path match).
 */

import { appendFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { getEnvContext } from '@cryptoduels/shared/lib/env-context';
import pino from 'pino';

// ── Redaction config (pino's slow-redact, v10) ─────────────────────
//
// slow-redact uses exact path matching (not substring). Well-known paths:
//   siweNonce (exact), token, apiKey, api_key, password, secret, proof,
//   authorization, privateKey, private_key, signature, signatures, sig,
//   message, rawMessage
//
// Compound key names (playerSignature, wsSignature, etc.) are caught by
// the redactDeep boundary layer (see below).

const REDACT_PATHS = [
  'siweNonce',
  'token',
  'apiKey',
  'api_key',
  'password',
  'secret',
  'proof',
  'authorization',
  'privateKey',
  'private_key',
  'signature',
  'signatures',
  'sig',
  'message',
  'rawMessage',
];

// ── Sensitive-key suffix patterns (for redactDeep boundary layer) ──
// OWASP WebSocket Security Cheat Sheet: tokens / signatures / private
// keys MUST be redacted from all logs.
// Reference: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html

const SUFFIX_PATTERNS = [
  'signature',
  'signatures',
  'sig',
  'authorization',
  'privatekey',
  'private_key',
  'token',
  'secret',
  'apikey',
  'api_key',
  'password',
  'proof',
] as const;

const EXACT_KEYS = new Set(['siweNonce', 'message', 'rawMessage']);

/**
 * Returns true when `key` is considered sensitive.
 */
function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (EXACT_KEYS.has(key)) return true;
  for (const pat of SUFFIX_PATTERNS) {
    if (lower.includes(pat)) return true;
  }
  return false;
}

const _seenCycleGuard = new WeakSet<object>();

/**
 * Walk a plain value, cloning objects/arrays and redacting sensitive keys.
 * BigInt values are stringified with an `n` suffix ("123n") so JSON
 * serialization never throws at the call site — review finding R4-001 caught
 * the pino migration dropping the old bigIntReplacer and turning bigint log
 * details (startedAtNs, numeric ids) into process-crashing throws.
 * Functions and symbols are kept as-is.
 * Depth cap: 8 (inclusive of the root call).
 * Cycle guard: module-level WeakSet shared across calls.
 */
export function redactDeep(value: unknown, _depth: number = 0): unknown {
  const MAX_DEPTH = 8;
  if (_depth >= MAX_DEPTH) return value;

  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value !== 'object') return value;

  const ref = value as object;
  if (_seenCycleGuard.has(ref)) return '[Circular]';
  _seenCycleGuard.add(ref);

  if (value instanceof Date) return new Date(value.getTime());

  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, _depth + 1));
  }

  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      clone[key] = '[REDACTED]';
    } else {
      clone[key] = redactDeep((value as Record<string, unknown>)[key], _depth + 1);
    }
  }
  return clone;
}

// ── Log level ──────────────────────────────────────────────────────

const LOG_LEVEL = (process.env.WORKER_LOG_LEVEL?.toLowerCase() ?? 'info') as
  | 'info'
  | 'warn'
  | 'error'
  | 'debug'
  | 'off';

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

// ── Environment context (read-once, frozen) ────────────────────────

const envCtx = getEnvContext();

// ── File tee path (resolved before logger init) ────────────────────

const LOG_FILE_PATH = resolveLogFilePath();

// ── Dual output: stdout + file tee ─────────────────────────────────

/** Creates a writable stream that duplicates every write to two destinations. */
function dualDestination(
  a: NodeJS.WritableStream,
  b: NodeJS.WritableStream,
): NodeJS.WritableStream {
  return {
    write(chunk: string | NodeJS.ArrayBufferView, _enc?: BufferEncoding, cb?: () => void) {
      const okA = a.write(chunk as string);
      if (okA) {
        b.write(chunk as string, cb);
      } else {
        a.once('drain', () => b.write(chunk as string, cb));
      }
    },
  } as unknown as NodeJS.WritableStream;
}

// ── Pino logger ────────────────────────────────────────────────────

const baseLogger = pino(
  {
    level: LOG_LEVEL === 'off' ? 'silent' : LOG_LEVEL,
    // Pino v10: `ts` option removed — ISO 8601 timestamp emitted by default
    // via the `time` key. Explicit `formatters.timestamp` is not needed
    // (default is `() => `time":"new Date().toISOString()``). We keep the
    // formatters block for future-proofing but omit it to keep things simple.
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
      remove: false,
    },
  },
  LOG_FILE_PATH
    ? dualDestination(
        process.stdout as unknown as NodeJS.WritableStream,
        pino.destination(LOG_FILE_PATH) as unknown as NodeJS.WritableStream,
      )
    : pino.destination(1),
);

// ── WideEvent builder ──────────────────────────────────────────────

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
 * as mandated by logging-best-practices.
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
    // Delegate to logger[level] so redaction layers apply.
    // Note: this creates a circular reference (logger calls emit via WideEvent,
    // WideEvent calls logger) — resolved by module evaluation order: logger
    // is assigned after the WideEvent class definition, and logger methods
    // don't instantiate WideEvent during module init.
    const fn = (logger as Record<string, unknown>)[level] as (
      action: string,
      details?: Record<string, unknown>,
    ) => void;
    fn(this.action, this.fields);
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

// ── Public API ─────────────────────────────────────────────────────

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

/**
 * Structured fields for a wide event (canonical log line).
 *
 * | Field       | Type           | Required | Example                              |
 * |-------------|----------------|----------|--------------------------------------|
 * | ts          | string         | ✅       | "2026-09-30T12:00:00.000Z"            |
 * | level       | string         | ✅       | "info" | "warn" | "error" | "debug"  |
 * | event       | string         | ✅       | "ws:command" | "saga:duel:create"            |
 * | requestId   | string         | ⬚        | "req-abc123"                          |
 * | playerId    | string         | ⬚        | "0xABCDEF...123456" (wallet address) |
 * | duelId      | string\|number | ⬚        | 42 or "42"                            |
 * | command     | string         | ⬚        | "queue:join" | "chess:move"           |
 * | latencyMs   | number         | ⬚        | 42                                    |
 * | outcome     | string         | ⬚        | "ok" | "error" | "rejected"          |
 * | errorCode   | string         | ⬚        | "DUPLICATE_REQUEST_ID"               |
 *
 * @remarks
 * Redaction is applied at the logger boundary via two layers:
 * (1) pino's native `redact` for well-known exact key paths, and
 * (2) `redactDeep` for compound key names via substring matching.
 */
export type WideEventFields = Record<string, unknown>;

/**
 * Structured logger instance.
 *
 * Function signature matches the previous hand-rolled logger:
 *   logger.info(action, details?)
 *   logger.warn(action, details?)
 *   logger.error(action, details?)
 *   logger.debug(action, details?)
 *
 * Uses pino's child-logger pattern with env context baked in.
 * redactDeep is applied at the boundary for compound key names
 * that pino's slow-redact (exact path match) cannot express.
 */
export const logger: {
  info: (action: string, details?: Record<string, unknown>) => void;
  warn: (action: string, details?: Record<string, unknown>) => void;
  error: (action: string, details?: Record<string, unknown>) => void;
  debug: (action: string, details?: Record<string, unknown>) => void;
} = {
  info: (action: string, details?: Record<string, unknown>) => {
    if (LOG_LEVEL === 'off') return;
    const safe = details ? redactDeep(details) : undefined;
    baseLogger.child({ ...envCtx, action }).info(safe);
  },
  warn: (action: string, details?: Record<string, unknown>) => {
    if (LOG_LEVEL === 'off') return;
    const safe = details ? redactDeep(details) : undefined;
    baseLogger.child({ ...envCtx, action }).warn(safe);
  },
  error: (action: string, details?: Record<string, unknown>) => {
    if (LOG_LEVEL === 'off') return;
    const safe = details ? redactDeep(details) : undefined;
    baseLogger.child({ ...envCtx, action }).error(safe);
  },
  debug: (action: string, details?: Record<string, unknown>) => {
    if (LOG_LEVEL === 'off') return;
    const safe = details ? redactDeep(details) : undefined;
    baseLogger.child({ ...envCtx, action }).debug(safe);
  },
};
