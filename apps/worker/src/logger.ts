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
import { bigIntReplacer } from '@cryptoduels/shared/lib/bigint-json';
import { getEnvContext } from '@cryptoduels/shared/lib/env-context';

// ── Redaction surface ──────────────────────────────────────────────
// OWASP WebSocket Security Cheat Sheet: tokens / signatures / private
// keys MUST be redacted from all logs.
// Reference: https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html
//
// Censoring strategy: case-insensitive substring match on the key name
// for known-sensitive suffixes (Signature, Token, Secret, Key, etc.).
// A small set of exact-keys uses strict equality instead.
//
// Note on `nonce`: plain `nonce` in duel contexts is game data
// (deterministic seed material) and must NOT be redacted. Only the
// SIWE login nonce (`siweNonce` exact key) is a credential and gets
// redacted. Documented distinction.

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

// Exact-key exceptions: only these literal keys are redacted.
// NOTE: plain 'nonce' is NOT here — it's game data in duel contexts.
// SIWE logins use the exact key 'siweNonce' which IS redacted.
// Compound nonce keys (e.g. 'loginNonce', 'requestNonce') match via
// the 'nonce' suffix below only if we add it, but the task says only
// 'siweNonce' exact. We handle 'siweNonce' exactly and compound forms
// via the nonce suffix only for keys that END with 'nonce'.
const EXACT_KEYS = new Set(['siweNonce', 'message', 'rawMessage']);

/**
 * Returns true when `key` is considered sensitive.
 */
function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  // Exact-key gate (overrides suffix rules)
  if (EXACT_KEYS.has(key)) return true;
  // Substring-based catch-all — handles plurals ("signatures" matches "signature")
  // and compound keys ("playerSignature" matches "signature").
  for (const pat of SUFFIX_PATTERNS) {
    if (lower.includes(pat)) return true;
  }
  return false;
}

/**
 * Walk a plain value, cloning objects/arrays and redacting sensitive keys.
 * Non-serialisable values (functions, symbols, BigInt) are kept as-is.
 * Depth cap: 8 (inclusive of the root call).
 * Cycle guard: module-level WeakSet shared across calls.
 *
 * Mirrors fast-redact's no-mutation guarantee: the caller's object
 * graph is never modified.
 */
const _seenCycleGuard = new WeakSet<object>();
export function redactDeep(value: unknown, _depth: number = 0): unknown {
  const MAX_DEPTH = 8;
  if (_depth >= MAX_DEPTH) return value;

  // Primitives — return as-is
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') {
    // BigInt is not JSON-serialisable but is a legitimate log value
    // — delegate to bigIntReplacer at stringify time.
    return value;
  }

  // Cycle guard
  const ref = value as object;
  if (_seenCycleGuard.has(ref)) return '[Circular]';
  _seenCycleGuard.add(ref);

  // Date — clone
  if (value instanceof Date) return new Date(value.getTime());

  // Array
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, _depth + 1));
  }

  // Plain object — clone + redact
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

  // Redact sensitive fields at the logger boundary so callers never
  // have to remember — signatures, tokens, SIWE messages, etc.
  const safeDetails = details ? redactDeep(details) : undefined;

  const entry: LogEntry = {
    action,
    level,
    timestamp: new Date().toISOString(),
    ...(safeDetails as Record<string, unknown> | undefined),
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
 * Redaction is applied automatically at the logger boundary via `redactDeep`.
 * Only `playerId` (wallet address) is exposed — no PII beyond that convention.
 * `latencyMs` and `duelId` are bigint-safe — the logger serialises them via
 * `bigIntReplacer` before `JSON.stringify`.
 */
export type WideEventFields = Record<string, unknown>;
