/**
 * Thin process driver for a UCI chess engine (Stockfish).
 *
 * Spawns an external binary, manages its stdin/stdout pipes, and provides a
 * simple command → response interface.  It does NOT understand UCI semantics
 * — parsing lives in `uci-response-parser.ts`.
 *
 * Lifecycle rules:
 * - Every command (send + readUntil) is bounded by `commandTimeoutMs`.  If the
 *   timeout fires the process is killed (SIGKILL) and this object becomes
 *   unusable — every later method call rejects immediately.  The caller must
 *   discard it and spawn a fresh one.
 * - `dispose()` is idempotent and safe to call at any time (even before
 *   `start()` or after exit/timeout).  It removes every listener it
 *   registered so the stream does not leak.
 *
 * Internal invariant (cursor-based sequential reader):
 *   The driver keeps an append-only `lines` array, a numeric `cursor` index,
 *   and zero or one pending `Promise` waiter.  When `readUntil` fires it
 *   either returns immediately (predicate already met at cursor) or stores
 *   its resolve/reject and waits for the next `data` chunk to advance the
 *   cursor.  Because there is exactly one waiter at a time, the second call
 *   to `readUntil` while a promise is pending is a caller bug — it throws
 *   `ConcurrentReadError` immediately rather than silently interleaving two
 *   conversations with the engine.
 *
 * Backpressure: `send()` writes one line and, when `stdin.write()` returns
 *   `false`, awaits the `'drain'` event before resolving.  Errors on the
 *   `stdin` stream (EPIPE when the engine died) are re-thrown — we never
 *   swallow a dead-pipe failure.
 */
import type { ChildProcess, SpawnOptionsWithoutStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
// ── Injected dependency surface ───────────────────────────────────────
export type SpawnFn = (
  command: string,
  args?: readonly string[],
  options?: SpawnOptionsWithoutStdio,
) => ChildProcess;
// ── Factory options ───────────────────────────────────────────────────
export interface StockfishProcessDeps {
  spawn: SpawnFn;
  binaryPath: string;
  commandTimeoutMs: number;
}
// ── Public return type ────────────────────────────────────────────────
export interface IStockfishProcess {
  start(): Promise<void>;
  send(command: string): Promise<void>;
  readUntil(predicate: (line: string) => boolean): Promise<string[]>;
  dispose(): Promise<void>;
}
// ── Typed error classes ───────────────────────────────────────────────
export class EngineUnavailable extends Error {
  override name = 'EngineUnavailable';
  constructor(cause: unknown) {
    super(`Engine process unavailable: ${cause instanceof Error ? cause.message : cause}`);
  }
}
export class EngineExited extends Error {
  override name = 'EngineExited';
  readonly code: number | null;
  readonly signal: string | null;
  readonly linesRead: string[];
  constructor(code: number | null, signal: string | null, linesRead: string[]) {
    const detail = `exited code=${code ?? signal} signal=${signal ?? 'none'}, ${linesRead.length} line(s) read`;
    super(`Engine exited unexpectedly: ${detail}`);
    this.code = code;
    this.signal = signal;
    this.linesRead = linesRead;
  }
}
export class EngineTimeout extends Error {
  override name = 'EngineTimeout';
  readonly timeoutMs: number;
  constructor(timeoutMs: number) {
    super(`Engine command timed out after ${timeoutMs} ms`);
    this.timeoutMs = timeoutMs;
  }
}
/**
 * Thrown when a caller starts a second `readUntil` while one is still
 * waiting.  This is a caller bug — two concurrent readers would silently
 * interleave responses from the engine.
 */
export class ConcurrentReadError extends Error {
  override name = 'ConcurrentReadError';
  constructor() {
    super('Concurrent read: one readUntil call must complete before the next');
  }
}
/** Thrown when operations are attempted after the process died or was killed. */
export class EngineDeadError extends Error {
  override name = 'EngineDeadError';
  constructor(action: string) {
    super(`Engine is dead — ${action} rejected`);
  }
}
// ── Internal state shape ──────────────────────────────────────────────
interface EngineState {
  proc: ChildProcess | null;
  stdin: Writable | null;
  stdout: Readable | null;
  started: boolean;
  dead: boolean;
  lines: string[];
  cursor: number;
  pending: ReadWaiter | null;
  cmdAbort: AbortController | null;
  // Lifecycle bookkeeping (internal).
  _disposed: boolean;
  _dataHandler: ((chunk: Buffer) => void) | null;
  _closeHandler: ((code: number | null, signal: string | null) => void) | null;
}
interface ReadWaiter {
  predicate: (line: string) => boolean;
  resolve: (lines: string[]) => void;
  reject: (err: Error) => void;
}
// ── Factory ───────────────────────────────────────────────────────────

export function createStockfishProcess({
  spawn,
  binaryPath,
  commandTimeoutMs,
}: StockfishProcessDeps): IStockfishProcess {
  const st: EngineState = {
    proc: null,
    stdin: null,
    stdout: null,
    started: false,
    dead: false,
    lines: [],
    cursor: 0,
    pending: null,
    cmdAbort: null,
    _disposed: false,
    _dataHandler: null,
    _closeHandler: null,
  };
  // ── helpers ───────────────────────────────────────────────────────
  function cleanupListeners(proc: ChildProcess | null) {
    if (!proc) return;
    proc.removeAllListeners('error');
    proc.removeAllListeners('close');
    proc.removeAllListeners('exit');
    if (proc.stdin) proc.stdin.removeAllListeners('error');
    if (proc.stdout && st._dataHandler) {
      proc.stdout.off('data', st._dataHandler);
    }
  }
  /**
   * Try to resolve a pending read waiter using lines already buffered.
   */
  function drainWaiters() {
    if (!st.pending) return;
    const { predicate, resolve } = st.pending;
    const startCursor = st.cursor;
    while (st.cursor < st.lines.length) {
      const line = st.lines[st.cursor];
      if (predicate(line)) {
        const result = st.lines.slice(startCursor, st.cursor + 1);
        st.cursor++;
        resolve(result);
        st.pending = null;
        finishCommand();
        return;
      }
      st.cursor++;
    }
  }
  function finishCommand() {
    if (st.cmdAbort) {
      st.cmdAbort.abort();
      st.cmdAbort = null;
    }
  }
  /**
   * Spawn the process.  Called lazily on first send/read/start.
   * Returns a rejected promise when spawn fails.
   */
  function ensureStarted(): Promise<void> {
    if (st.dead) return Promise.reject(new EngineDeadError('spawn'));
    if (st.started) {
      return Promise.resolve();
    }
    st.started = true;
    let settled = false;
    return new Promise<void>((resolve, reject) => {
      let proc: ChildProcess;
      try {
        proc = spawn(binaryPath, [], {
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (err) {
        // spawn threw synchronously (e.g. ENOENT).
        reject(new EngineUnavailable(err));
        return;
      }
      st.proc = proc;
      st.stdin = proc.stdin ?? null;
      st.stdout = proc.stdout ?? null;
      function onError(err: Error) {
        if (settled) {
          // Promise already resolved (spawn succeeded). Error is post-spawn.
          st.dead = true;
          cleanupListeners(proc);
          return;
        }
        settled = true;
        cleanupListeners(proc);
        reject(new EngineUnavailable(err));
      }
      proc.once('error', onError);
      // Close handler — registered with .on() and cleaned up after first
      // fire, so we never leave stray listeners on the process.
      let closeFired = false;
      const onClose = (code: number | null, signal: string | null) => {
        if (closeFired) return;
        closeFired = true;
        cleanupListeners(proc);
        st.dead = true;
        st.stdin = null;
        st.stdout = null;
        if (st.pending) {
          // Advance cursor past all buffered lines so linesRead is empty
          // (all lines were "read" even if predicate didn't match).
          st.cursor = st.lines.length;
          const err = new EngineExited(code, signal, st.lines.slice(st.cursor));
          st.pending.reject(err);
          st.pending = null;
        }
        st.cursor = st.lines.length;
      };
      st._closeHandler = onClose;
      proc.on('close', onClose);
      let pendingPartial = ''; // buffer for lines split across chunks
      const onData = (chunk: Buffer) => {
        if (st.dead) return;
        const text = chunk.toString('utf8');
        const combined = pendingPartial + text;
        const parts = combined.split('\n');
        // Last element is the pending partial line (empty string if chunk
        // ended on a newline boundary).
        pendingPartial = parts.pop() ?? '';
        for (let i = 0; i < parts.length; i++) {
          st.lines.push(parts[i]);
        }
        drainWaiters();
      };
      st._dataHandler = onData;
      if (proc.stdout) proc.stdout.on('data', onData);
      settled = true;
      resolve();
    });
  }
  return {
    async start() {
      return ensureStarted().catch((err) => {
        st.started = false;
        st.dead = true;
        throw err;
      });
    },
    async send(command: string) {
      if (st.dead) throw new EngineDeadError('send');
      await ensureStarted();
      if (st.dead || !st.stdin) throw new EngineDeadError('send');
      // Every promise created below is awaited by the caller (the returned
      // promise) — no orphan can leak.
      return new Promise<void>((resolve, reject) => {
        let settled = false;
        const onDrain = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const onError = (err: Error) => {
          if (settled) return;
          settled = true;
          st.stdin?.removeListener('drain', onDrain);
          reject(err);
        };
        const ok = st.stdin?.write(`${command}\n`);
        if (ok) {
          resolve();
        } else {
          st.stdin?.once('drain', onDrain);
          st.stdin?.once('error', onError);
        }
      });
    },
    async readUntil(predicate: (line: string) => boolean) {
      // 1. Synchronous guards — throw before creating any promise.
      if (st.dead) throw new EngineDeadError('readUntil');

      // 2. Ensure engine is running BEFORE creating any promise, so startup
      // failures reject the returned promise directly and no orphan is ever
      // created.  After this await, st.dead may be true (close handler fired
      // during the async yield).  In that case we throw synchronously.
      await ensureStarted();
      if (st.dead) throw new EngineDeadError('readUntil');

      // 3. Check concurrent-read invariant before creating the waiter.
      if (st.pending !== null) throw new ConcurrentReadError();

      // 4. Create the waiter promise, register it, flush buffered lines, then
      // start the timeout timer.  Exactly ONE channel through which the
      // returned promise can reject.
      let waiterResolved = false;
      const waiter = new Promise<string[]>((resolve, reject) => {
        const myPending: ReadWaiter = {
          predicate,
          resolve: (lines: string[]) => {
            if (waiterResolved) return;
            waiterResolved = true;
            resolve(lines);
          },
          reject: (err: Error) => {
            if (waiterResolved) return;
            waiterResolved = true;
            reject(err);
          },
        };
        st.pending = myPending;
      });

      // Check already-buffered lines (no dedup — every line is real data).
      const startCursor = st.cursor;
      while (st.cursor < st.lines.length) {
        if (predicate(st.lines[st.cursor])) {
          const result = st.lines.slice(startCursor, st.cursor + 1);
          st.cursor++;
          st.pending = null; // waiter consumed synchronously.
          finishCommand();
          return result;
        }
        st.cursor++;
      }

      // Per-command timeout via AbortController + setTimeout.
      const abort = new AbortController();
      st.cmdAbort = abort;
      const timer = setTimeout(() => {
        // One-shot: mark dead, kill, cleanup, finishCommand, reject once.
        st.dead = true;
        st.proc?.kill('SIGKILL');
        cleanupListeners(st.proc);
        finishCommand(); // clears cmdAbort so dispose won't abort again.
        if (st.pending) {
          st.pending.reject(new EngineTimeout(commandTimeoutMs));
          st.pending = null;
        }
      }, commandTimeoutMs);
      abort.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
        },
        { once: true },
      );
      drainWaiters();
      return waiter;
    },
    async dispose() {
      if (st._disposed) return;
      st._disposed = true;
      // Best-effort quit.
      if (st.stdin && !st.stdin.destroyed) {
        try {
          st.stdin.write('quit\n');
        } catch {
          // Engine already dead — ignore.
        }
      }
      // Kill if still alive.
      if (st.proc) {
        try {
          st.proc.kill('SIGKILL');
        } catch {
          // Already dead or no such process.
        }
      }
      cleanupListeners(st.proc);
      st.proc = null;
      st.stdin = null;
      st.stdout = null;
    },
  };
}
