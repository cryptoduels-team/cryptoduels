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
 * Optional OTLP log export: when the standard `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`
 * (or `OTEL_EXPORTER_OTLP_ENDPOINT`) is set, lines are ALSO shipped to an OTLP
 * endpoint through `pino-opentelemetry-transport` (Axiom in production). It is
 * ADDITIVE and OFF by default: with no endpoint the logger is byte-identical to
 * before and no worker thread is spawned. See docs/runbooks/log-shipping-axiom.md.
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
import { currentContextFields } from './infra/async-context.js';
import { redactDeep } from './infra/logger-redaction.js';
import {
  createOtlpFailureReporter,
  createOtlpStreamOrUndefined,
  isOtlpEndpointMisconfigured,
  normalizeOtlpEndpointEnv,
  resolveOtlpLogsConfig,
} from './infra/otel-logs.js';

export { redactDeep } from './infra/logger-redaction.js';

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

// ── Destinations: stdout (+ file tee) and, when configured, OTLP ───

const baseDestination = LOG_FILE_PATH
  ? dualDestination(
      process.stdout as unknown as NodeJS.WritableStream,
      pino.destination(LOG_FILE_PATH) as unknown as NodeJS.WritableStream,
    )
  : pino.destination(1);

/**
 * OTLP export is additive: the transport reads the standard OpenTelemetry env
 * vars itself, so this module only decides whether to attach it. A misconfigured
 * endpoint warns once (the operator asked to ship and is not shipping) but never
 * breaks the stdout destination.
 */
normalizeOtlpEndpointEnv(process.env);
const otlpConfig = resolveOtlpLogsConfig(process.env);
if (isOtlpEndpointMisconfigured(process.env)) {
  console.warn(
    JSON.stringify({
      action: 'logger:otlp_endpoint_rejected',
      level: 'warn',
      timestamp: new Date().toISOString(),
      reason: 'endpoint_is_not_an_http_url',
    }),
  );
}

/**
 * Rate-limited reporter (see otel-logs.ts). One-shot was wrong: an endpoint can
 * fail at boot and fail again days later, and swallowing every later failure is
 * how observability dies unnoticed.
 */
const warnOtlpFailure = createOtlpFailureReporter();

const otlpStream = otlpConfig
  ? createOtlpStreamOrUndefined(
      () => pino.transport({ target: 'pino-opentelemetry-transport' }),
      warnOtlpFailure,
    )
  : undefined;

const destination = otlpStream
  ? pino.multistream([{ stream: baseDestination }, { stream: otlpStream }])
  : baseDestination;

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
  destination,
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
 * One wide event as it is about to be serialized.
 *
 * `fields` is the **post-redaction** payload, so an observer sees the same bytes
 * production ships; `context` is the ambient env + request scope that pino binds
 * to the child logger (playerId, correlationId, duelId, command).
 */
export interface WideEventRecord {
  readonly level: LogLevel;
  readonly action: string;
  readonly fields: Record<string, unknown> | undefined;
  readonly context: Record<string, unknown>;
}

export type WideEventObserver = (record: WideEventRecord) => void;

/**
 * In-process observers. Empty in production, which is what makes this seam free:
 * the only cost on the hot path is one `Set.size` read per log call.
 *
 * Why it exists: a test that proves a log line is a contract ("emits warn with
 * `reaper:refund_overflow` and the duelId") cannot be written by mocking the
 * logger — the mock asserts the call it was told to expect, not the line the
 * worker emits. Observing the real record proves the action, the level, the
 * post-redaction fields and the ambient context, and it survives refactors that
 * change how the logger is reached.
 *
 * Hot path (WS handlers, saga steps, operator loop): observers are notified
 * BEFORE the level filter (`WORKER_LOG_LEVEL=off` must not hide an event from an
 * observer) and a throwing observer is swallowed — a logging seam can never break
 * a path that moves funds.
 */
const wideEventObservers = new Set<WideEventObserver>();

/**
 * Attach an in-process observer and get the detach function back.
 *
 * ```ts
 * const stop = observeWideEvents((event) => events.push(event));
 * try { resolveDuel(...); } finally { stop(); }
 * ```
 */
export function observeWideEvents(observer: WideEventObserver): () => void {
  wideEventObservers.add(observer);
  return () => {
    wideEventObservers.delete(observer);
  };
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
    logAt('info', action, details);
  },
  warn: (action: string, details?: Record<string, unknown>) => {
    logAt('warn', action, details);
  },
  error: (action: string, details?: Record<string, unknown>) => {
    logAt('error', action, details);
  },
  debug: (action: string, details?: Record<string, unknown>) => {
    logAt('debug', action, details);
  },
};

/**
 * Shared emit path: redacts, then binds env + request-scoped context.
 *
 * Request-scoped fields (playerId/correlationId/duelId/command) come from the
 * AsyncLocalStorage scope established by the WS handler, so every line emitted
 * while handling a message carries its origin without threading a context
 * object through call signatures. Explicit `details` keys win: pino merges the
 * bound child fields first and the log object last.
 */
function logAt(
  level: 'info' | 'warn' | 'error' | 'debug',
  action: string,
  details?: Record<string, unknown>,
): void {
  // Redaction and the log call are both inside the guard: this runs on WS
  // handlers, saga steps and the operator loop, so nothing here may throw into a
  // caller that is moving funds. A redaction failure falls back to the raw
  // payload rather than losing the line — a malformed object (a proxy with a
  // throwing trap, a getter that throws) must not silence the event.
  let safe: Record<string, unknown> | undefined;
  try {
    // redactDeep is typed as unknown→unknown (it walks arbitrary JSON), so the
    // boundary narrows it once, here, instead of at every call site.
    safe = details ? (redactDeep(details) as Record<string, unknown>) : undefined;
  } catch (err) {
    safe = details;
    warnOtlpFailure(err);
  }
  if (wideEventObservers.size > 0) {
    const record: WideEventRecord = {
      level,
      action,
      fields: safe,
      context: { ...envCtx, ...currentContextFields() },
    };
    for (const observe of wideEventObservers) {
      try {
        observe(record);
      } catch {
        // An observer is diagnostic tooling; it must never break the caller.
      }
    }
  }
  if (LOG_LEVEL === 'off') return;
  try {
    baseLogger.child({ ...envCtx, ...currentContextFields(), action })[level](safe);
  } catch (err) {
    // A logging failure must never break the caller: this runs on WS handlers and
    // saga steps that move funds. The transport reports its own failures above.
    warnOtlpFailure(err);
  }
}

/** Flush queued records before exit: the OTLP transport is a worker thread, so
 * its queue dies with the process — taking the last seconds before a restart. */
export function flushLogger(): void {
  try {
    baseLogger.flush();
  } catch {
    /* silent on purpose: never turn a shutdown into a crash */
  }
}
