/**
 * Cursor-based sequential line reader for UCI engine output.
 *
 * Maintains an append-only buffer of lines, a numeric cursor, and a single
 * pending read promise.  Lines are pushed in chunks and the cursor advances
 * forward only.  The reader is strictly sequential — there is at most one
 * pending waiter at a time, and a second `readUntil` throws
 * `ConcurrentReadError`.
 *
 * Usage:
 * 1. Call `pushLines(text)` each time stdout emits a `data` chunk.
 * 2. Call `readUntil(predicate)` to start a read — returns a promise that
 *    resolves when the predicate matches a line at or after the cursor.
 * 3. When the engine closes, call `advanceCursorToEnd()` so that
 *    `linesRead()` returns an empty array (all lines were "read").
 */
// ── Error ─────────────────────────────────────────────────────────────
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

// ── Interface ───────────────────────────────────────────────────────────
export interface CursorLineReader {
  /** Push lines from a stdout data chunk (handles partial lines). */
  pushLines(chunk: string): void;
  /**
   * Start a new read.  Throws `ConcurrentReadError` if a read is already
   * pending.  Returns a promise that resolves when the predicate matches a
   * line at or after the current cursor position.
   */
  readUntil(predicate: (line: string) => boolean): Promise<string[]>;
  /**
   * Advance the cursor past all buffered lines.  Call on engine close so
   * that `linesRead()` returns an empty array (all lines were "read").
   */
  advanceCursorToEnd(): void;
  /**
   * Lines from the cursor to the end of the buffer — unconsumed lines.
   */
  linesRead(): string[];
  /** Whether a read is currently pending. */
  hasPending(): boolean;
  /**
   * Reject the pending waiter (if any) with `err` and clear it.
   * Used when the engine exits unexpectedly.
   */
  abortPending(err: Error): void;
}

// ── Internal types ─────────────────────────────────────────────────────
interface ReadWaiter {
  predicate: (line: string) => boolean;
  resolve: (lines: string[]) => void;
  reject: (err: Error) => void;
}

// ── Implementation ─────────────────────────────────────────────────────

/** Creates a fresh cursor-based line reader. */
export function createCursorLineReader(): CursorLineReader {
  const lines: string[] = [];
  let cursor = 0;
  let pending: ReadWaiter | null = null;
  let pendingPartial = '';

  /**
   * Try to resolve a pending read waiter using lines already buffered.
   * Must be called every time new lines are pushed or a read is started.
   */
  function drain() {
    if (!pending) return;
    const { predicate, resolve } = pending;
    const startCursor = cursor;
    while (cursor < lines.length) {
      if (predicate(lines[cursor])) {
        const result = lines.slice(startCursor, cursor + 1);
        cursor++;
        resolve(result);
        pending = null;
        return;
      }
      cursor++;
    }
  }

  return {
    /** Push text from a stdout chunk.  Splits on newlines, buffers partials. */
    pushLines(chunk: string) {
      const combined = pendingPartial + chunk;
      const parts = combined.split('\n');
      pendingPartial = parts.pop() ?? '';
      for (let i = 0; i < parts.length; i++) {
        lines.push(parts[i]);
      }
      drain();
    },
    /**
     * Create a read promise.  Drains buffered lines; if the predicate
     * matches a line at or after the cursor the promise resolves
     * immediately.  Otherwise it stays pending until more lines arrive.
     */
    readUntil(predicate: (line: string) => boolean) {
      if (pending !== null) throw new ConcurrentReadError();

      let waiterResolved = false;
      const waiter = new Promise<string[]>((resolve, reject) => {
        pending = {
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
      });
      drain();
      return waiter;
    },
    /** Move cursor past every buffered line (no-op if already at end). */
    advanceCursorToEnd() {
      cursor = lines.length;
    },
    /** Lines from cursor to end — unconsumed output. */
    linesRead() {
      return lines.slice(cursor);
    },
    /** True if a read is currently waiting. */
    hasPending() {
      return pending !== null;
    },
    /**
     * Reject the pending waiter (if any).  Must be called when the engine
     * exits unexpectedly so that in-flight reads receive `EngineExited`.
     */
    abortPending(err: Error) {
      if (pending) {
        pending.reject(err);
        pending = null;
      }
    },
  };
}
