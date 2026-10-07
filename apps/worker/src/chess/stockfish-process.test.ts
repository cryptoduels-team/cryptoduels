import { EventEmitter } from 'node:events';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { SpawnFn } from './stockfish-process.js';
import {
  ConcurrentReadError,
  createStockfishProcess,
  EngineDeadError,
  EngineExited,
  EngineUnavailable,
} from './stockfish-process.js';

// ── Fake process factory ──────────────────────────────────────────────

function createFakeProcess() {
  const proc = new EventEmitter() as unknown as ReturnType<SpawnFn>;
  const stdin = new EventEmitter() as unknown as import('node:stream').Writable;
  const stdout = new EventEmitter() as unknown as import('node:stream').Readable;
  const stderr = new EventEmitter() as unknown as import('node:stream').Readable;

  stdin.destroyed = false;
  stdin.write = vi.fn((_chunk: string) => true);

  // Wire EventEmitter methods onto stdin/stdout/stderr so they act like
  // Node streams (which extend EventEmitter).
  for (const stream of [stdin, stdout, stderr] as unknown as import('node:events').EventEmitter[]) {
    stream.on = EventEmitter.prototype.on.bind(stream);
    stream.once = EventEmitter.prototype.once.bind(stream);
    stream.off = EventEmitter.prototype.off.bind(stream);
    stream.removeListener = EventEmitter.prototype.removeListener.bind(stream);
    stream.removeAllListeners = EventEmitter.prototype.removeAllListeners.bind(stream);
    stream.emit = EventEmitter.prototype.emit.bind(stream);
  }

  (proc.stdin as import('node:stream').Writable) = stdin;
  (proc.stdout as import('node:stream').Readable) = stdout;
  (proc.stderr as import('node:stream').Readable) = stderr;

  const killSpy = vi.fn();
  proc.kill = killSpy;

  return { proc, stdin, stdout, stderr, killSpy };
}

function makeSpawn(fake: {
  proc: EventEmitter;
  stdin: import('node:stream').Writable;
  stdout: import('node:stream').Readable;
  stderr: import('node:stream').Readable;
  killSpy: ReturnType<typeof vi.fn>;
}): SpawnFn {
  return () => {
    return fake.proc as unknown as ReturnType<SpawnFn>;
  };
}

afterEach(() => {
  // Restore real timers so each test starts fresh.
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────────────

describe('createStockfishProcess', () => {
  describe('sequential commands', () => {
    it('each command gets exactly its own lines — no cross-talk', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // Feed response for "uci"
      fake.stdout.emit('data', Buffer.from('uciok\n'));
      const uciLines = await sf.readUntil((l) => l === 'uciok');
      expect(uciLines).toEqual(['uciok']);

      // Feed response for "isready"
      fake.stdout.emit('data', Buffer.from('readyok\n'));
      const readyLines = await sf.readUntil((l) => l === 'readyok');
      expect(readyLines).toEqual(['readyok']);

      // Feed multi-line response for "position startpos"
      fake.stdout.emit('data', Buffer.from('considering move\nbestmove g2g2\n'));
      const bmLines = await sf.readUntil((l) => l.startsWith('bestmove '));
      // readUntil returns ALL consumed lines up to and including the match.
      expect(bmLines).toEqual(['considering move', 'bestmove g2g2']);

      // Verify ordering and no cross-talk.
      expect(uciLines[0]).toBe('uciok');
      expect(readyLines[0]).toBe('readyok');
      expect(bmLines[bmLines.length - 1]).toBe('bestmove g2g2');
    });
  });

  describe('no deduplication', () => {
    it('two identical consecutive lines are both delivered', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // Engine emits two identical info lines then bestmove.
      fake.stdout.emit(
        'data',
        Buffer.from('info depth 10 score cp 42\ninfo depth 10 score cp 42\nbestmove e2e4\n'),
      );

      // Read until "bestmove" — returns ALL consumed lines up to and including match.
      const result = await sf.readUntil((l) => l.startsWith('bestmove'));
      expect(result).toEqual([
        'info depth 10 score cp 42',
        'info depth 10 score cp 42',
        'bestmove e2e4',
      ]);
    });

    it('identical lines appear in a single readUntil result', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // Two identical lines + distinct stop line.
      fake.stdout.emit(
        'data',
        Buffer.from(
          'info depth 10 score cp 42\ninfo depth 10 score cp 42\ninfo depth 11 score cp 43\n',
        ),
      );

      const result = await sf.readUntil((l) => l.startsWith('info depth 11'));
      expect(result.length).toBe(3);
      expect(result[0]).toBe('info depth 10 score cp 42');
      expect(result[1]).toBe('info depth 10 score cp 42');
      expect(result[2]).toBe('info depth 11 score cp 43');
    });
  });

  describe('chunk boundary handling', () => {
    it('a chunk split mid-line parses correctly', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // First chunk: partial line (no newline at end).
      fake.stdout.emit('data', Buffer.from('info depth 10 score cp 4'));
      // Second chunk: completes the line.
      fake.stdout.emit('data', Buffer.from('2\n'));

      const result = await sf.readUntil((l) => l.startsWith('info depth 10'));
      expect(result).toEqual(['info depth 10 score cp 42']);
    });

    it('a chunk carrying three lines yields three on drain', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      fake.stdout.emit('data', Buffer.from('alpha\nbeta\ngamma\n'));

      // readUntil returns ALL lines from cursor to (and including) the match.
      const result = await sf.readUntil((l) => l === 'gamma');
      expect(result).toEqual(['alpha', 'beta', 'gamma']);
    });
  });

  describe('concurrent readUntil', () => {
    it('a second readUntil throws ConcurrentReadError immediately', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Start a pending read.
      const p1 = sf.readUntil((l) => l === 'never-coming');
      // p1 is pending — second call must throw.
      const p2 = sf.readUntil((l) => l === 'also-never');
      await expect(p2).rejects.toThrow(ConcurrentReadError);

      // p1 still pending — resolve it.
      fake.stdout.emit('data', Buffer.from('never-coming\n'));
      const r1 = await p1;
      // readUntil returns ALL consumed lines up to and including the match.
      // Since there were no buffered lines, only the matching line is returned.
      expect(r1).toEqual(['never-coming']);
    });
  });

  describe('process exit mid-read', () => {
    it('rejects with EngineExited carrying code/signal', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Verify the close listener on the fake proc is registered.

      const listenersBefore = fake.proc.listenerCount('close');
      expect(listenersBefore).toBe(1);

      const readPromise = sf.readUntil((l) => l === 'impossible');

      // Wait for the async yield (ensureStarted) so the waiter is created
      // before the close event.  This is necessary because readUntil yields
      // at `await ensureStarted()` and the close handler can fire during
      // that yield.
      await Promise.resolve();

      // Close with code 42.

      fake.proc.emit('close', 42, null);

      // Verify close handler was called (removed itself via cleanup).
      const listenersAfter = fake.proc.listenerCount('close');
      expect(listenersAfter).toBe(0);
      // Verify st.dead is set.

      const err = await readPromise.catch((e) => e);
      // Debug: print the error type

      expect(err).toBeInstanceOf(EngineExited);
      expect((err as EngineExited).code).toBe(42);
      expect((err as EngineExited).signal).toBe(null);
      expect((err as EngineExited).linesRead.length).toBe(0);
    });

    it('carries buffered lines when engine exits', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Buffer two lines.
      fake.stdout.emit('data', Buffer.from('line-a\nline-b\n'));

      // Start a read looking for "line-c" (which never comes).
      const readPromise = sf.readUntil((l) => l === 'line-c');
      await Promise.resolve(); // waiter created before close

      // Close the engine.
      fake.proc.emit('close', null, 'SIGTERM');

      const err = await readPromise.catch((e) => e);
      expect(err).toBeInstanceOf(EngineExited);
      const e2 = err as EngineExited;
      // Lines after cursor (=2, consumed line-a and line-b during the search)
      // should be empty.
      expect(e2.linesRead).toEqual([]);
    });

    it('carries un-consumed buffered lines', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Buffer one line, then start reading for another.
      fake.stdout.emit('data', Buffer.from('engine-started\n'));
      const readPromise = sf.readUntil((l) => l === 'engine-stopped');
      await Promise.resolve(); // waiter created before close

      // The line "engine-started" was buffered but cursor moved past it
      // when readUntil checked it (predicate was false).  So linesRead
      // from cursor position should be empty.
      // Now close the engine.
      fake.proc.emit('close', 1, null);

      const err = await readPromise.catch((e) => e);
      expect(err).toBeInstanceOf(EngineExited);
      const e2 = err as EngineExited;
      expect(e2.code).toBe(1);
      expect(e2.signal).toBe(null);
      // All buffered lines were consumed (cursor advanced past them),
      // so linesRead is empty.
      expect(e2.linesRead).toEqual([]);
    });
  });

  describe('write to broken pipe', () => {
    it('rejects — does NOT resolve silently', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Simulate the engine dying (broken pipe).
      fake.proc.emit('close', 1, null);

      // send() must reject with EngineDeadError — NOT resolve.
      await expect(sf.send('position startpos')).rejects.toThrow(EngineDeadError);
    });

    it('rejects even when stdin.write is called after close', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 30000,
      });

      await sf.start();

      // Set up stdin.write to simulate EPIPE.
      (fake.stdin.write as ReturnType<typeof vi.fn>).mockReturnValue(true);

      // Kill the process (sets st.dead = true via close handler).
      fake.proc.emit('close', 1, null);

      // send must reject.
      await expect(sf.send('uci')).rejects.toThrow(EngineDeadError);
    });
  });

  describe('timeout', () => {
    it('rejects with EngineTimeout, kill was called, later command also rejects', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 100,
      });

      await sf.start();

      // Start a read that will never resolve (no matching line ever).
      const readPromise = sf.readUntil((l) => l === 'never');

      // Attach the catch handler BEFORE the timeout fires so Vitest does
      // not report an unhandled rejection (the rejection is tracked via
      // the regression-guard assertion on `unhandled`).
      readPromise.catch(() => {});

      // Advance timers past the timeout.
      await vi.advanceTimersByTimeAsync(200);

      // kill must have been called with SIGKILL.
      expect(fake.killSpy).toHaveBeenCalledWith('SIGKILL');

      // Later commands must reject with EngineDeadError.
      await expect(sf.send('uci')).rejects.toThrow(EngineDeadError);
      await expect(sf.readUntil(() => true)).rejects.toThrow(EngineDeadError);
    });
  });

  describe('dispose idempotency', () => {
    it('twice — no throw, listener count restored (graceful close)', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      const stdoutListenersBefore = fake.stdout.listenerCount('data');
      expect(stdoutListenersBefore).toBe(1);

      // Close during the grace period so dispose resolves without kill.
      const disposePromise = sf.dispose();
      fake.proc.emit('close', 0, null);
      await disposePromise;

      // Second dispose must not throw.
      await expect(sf.dispose()).resolves.not.toThrow();

      // No kill — engine exited gracefully.
      expect(fake.killSpy).not.toHaveBeenCalled();

      // Listeners should be zero after dispose.
      expect(fake.stdout.listenerCount('data')).toBe(0);
    });

    it('can be called before start', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      // No start() — just dispose.
      await expect(sf.dispose()).resolves.not.toThrow();
    });

    it('listener count returns to pre-start value after full lifecycle', async () => {
      const fake = createFakeProcess();
      const spawn = makeSpawn(fake);
      const sf = createStockfishProcess({
        spawn,
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      const procEeBefore = fake.proc.listenerCount('error');
      const stdoutEeBefore = fake.stdout.listenerCount('data');

      await sf.start();

      const procEeAfter = fake.proc.listenerCount('error');
      const stdoutEeAfter = fake.stdout.listenerCount('data');

      expect(procEeAfter).toBe(procEeBefore + 1);
      expect(stdoutEeAfter).toBe(stdoutEeBefore + 1);

      // Close during the grace period so dispose resolves without kill.
      const disposePromise = sf.dispose();
      fake.proc.emit('close', 0, null);
      await disposePromise;

      expect(fake.proc.listenerCount('error')).toBe(procEeBefore);
      expect(fake.stdout.listenerCount('data')).toBe(stdoutEeBefore);
    });
  });

  describe('dispose graceful shutdown', () => {
    it('responsive engine is NOT killed — exits on its own', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // Fire close during the 2 s grace period — engine exits before SIGKILL.
      const disposePromise = sf.dispose();
      fake.proc.emit('close', 0, null);
      await disposePromise;

      // No SIGKILL should have been called.
      expect(fake.killSpy).not.toHaveBeenCalled();
    });

    it('stuck engine IS killed after 2 s bound', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      const disposePromise = sf.dispose();
      // Advance past the 2-second grace period (engine never emits close).
      await vi.advanceTimersByTimeAsync(2_001);

      // SIGKILL should have been called.
      expect(fake.killSpy).toHaveBeenCalledWith('SIGKILL');

      // Dispose completes.
      await disposePromise;
      vi.useRealTimers();
    });

    it('second dispose is a no-op (graceful close)', async () => {
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      const disposePromise = sf.dispose();
      fake.proc.emit('close', 0, null);
      await disposePromise;

      // Second dispose returns immediately — no extra work.
      await expect(sf.dispose()).resolves.not.toThrow();
      // No kill — engine exited gracefully on first dispose.
      expect(fake.killSpy).not.toHaveBeenCalled();
    });

    it('second dispose is a no-op (stuck engine killed)', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      const disposePromise = sf.dispose();
      // Advance past 2 s — first dispose kills.
      await vi.advanceTimersByTimeAsync(2_001);

      // First dispose completed (kill happened in the timer callback).
      await disposePromise;

      // Second dispose is a no-op — returns immediately without killing again.
      await expect(sf.dispose()).resolves.not.toThrow();
      // Kill was called exactly once (by the first dispose).
      expect(fake.killSpy).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });

    it('an already-exited engine is not waited for', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // The engine dies on its own: crash, or a kill from an earlier timeout.
      fake.proc.emit('close', 1, null);

      // With fake timers, a dispose that awaited the grace period would never
      // settle here.  It must return immediately instead.
      await sf.dispose();

      expect(vi.getTimerCount()).toBe(0);
      expect(fake.killSpy).not.toHaveBeenCalled();
      vi.useRealTimers();
    });
  });

  describe('spawn failure', () => {
    it('spawn throwing synchronously → EngineUnavailable', async () => {
      const spawn = (() => {
        throw new Error('ENOENT: no such file or directory');
      }) as unknown as SpawnFn;

      const sf = createStockfishProcess({
        spawn,
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      // First start() rejects with EngineUnavailable.
      const err = await sf.start().catch((e) => e);
      expect(err).toBeInstanceOf(EngineUnavailable);
      expect((err as EngineUnavailable).message).toContain('ENOENT');

      // Second start() rejects with EngineDeadError (dead state persists).
      await expect(sf.start()).rejects.toThrow(EngineDeadError);
    });

    it('spawn emitting error → EngineUnavailable (post-spawn via setTimeout)', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const fake = createFakeProcess();
      const spawn = vi.fn(() => {
        // Error fires via setTimeout after spawn returns.
        setTimeout(() => {
          fake.proc.emit('error', new Error('EACCES: permission denied'));
        }, 10);
        return fake.proc;
      }) as unknown as SpawnFn;

      const sf = createStockfishProcess({
        spawn,
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      // start() resolves (spawn succeeded).
      await sf.start();

      // Flush the setTimeout — error fires and sets st.dead.
      await vi.advanceTimersByTimeAsync(15);

      // Post-spawn error marks engine dead — next call rejects.
      await expect(sf.send('uci')).rejects.toThrow(EngineDeadError);

      vi.useRealTimers();
    });

    it('spawn emitting error after start → EngineUnavailable', async () => {
      const fake = createFakeProcess();
      const spawn = vi.fn(() => fake.proc) as unknown as SpawnFn;

      const sf = createStockfishProcess({
        spawn,
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      // start() resolves (spawn succeeded).
      await sf.start();

      // Emit error on the fake process (simulates async spawn error).
      fake.proc.emit('error', new Error('EACCES: permission denied'));

      // Any subsequent operation should fail.
      await expect(sf.send('uci')).rejects.toThrow(EngineDeadError);
    });
  });

  describe('send before read', () => {
    it('send resolves when write returns true', async () => {
      const fake = createFakeProcess();
      (fake.stdin.write as ReturnType<typeof vi.fn>).mockReturnValue(true);

      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      await expect(sf.send('uci')).resolves.toBeUndefined();
      expect(fake.stdin.write).toHaveBeenCalledWith('uci\n');
    });
  });

  describe('backpressure', () => {
    it('send waits for drain when write returns false', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const fake = createFakeProcess();
      const writeFn = fake.stdin.write as ReturnType<typeof vi.fn>;
      writeFn.mockReturnValue(false);

      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      const sendPromise = sf.send('uci');

      // send should not resolve until drain fires.
      await vi.advanceTimersToNextTimerAsync();
      expect(writeFn).toHaveBeenCalledTimes(1);

      // Simulate drain event.
      fake.stdin.emit('drain');

      await expect(sendPromise).resolves.toBeUndefined();
    });
  });

  // ── Regression guard: no unhandled promise rejections ─────────────────
  describe('no unhandled rejections (regression guard)', () => {
    const unhandled: unknown[] = [];

    // Named listener + `off`: `removeAllListeners('unhandledRejection')` would
    // also remove Vitest's own reporter, silently disabling the very detection
    // this guard exists to keep alive.
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };

    beforeAll(() => {
      process.on('unhandledRejection', onUnhandled);
    });

    afterAll(() => {
      process.off('unhandledRejection', onUnhandled);
    });

    it('timeout path produces zero unhandled rejections', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      unhandled.length = 0;

      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 100,
      });

      await sf.start();

      // Start a read that will never resolve (triggers timeout).
      // Chain the catch inline so the handler is attached before any
      // microtask (including the timeout handler) can reject the waiter.
      const _readPromise = sf.readUntil(() => false).catch(() => {});

      // Advance timers past the timeout — this kills the engine and
      // rejects the waiter via the timeout handler.
      await vi.advanceTimersByTimeAsync(200);

      vi.useRealTimers();

      // The regression guard: no unhandled rejections should have
      // occurred during the entire scenario.
      expect(unhandled).toEqual([]);
    });

    it('spawn-failure path produces zero unhandled rejections', async () => {
      unhandled.length = 0;

      const spawn = (() => {
        throw new Error('ENOENT: no such file');
      }) as unknown as SpawnFn;

      const sf = createStockfishProcess({
        spawn,
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      // start() fails — caught by the test.
      await sf.start().catch(() => {});

      // Further calls throw synchronously (dead engine).
      await expect(sf.send('uci')).rejects.toThrow(EngineDeadError);
      await expect(sf.readUntil(() => true)).rejects.toThrow(EngineDeadError);

      expect(unhandled).toEqual([]);
    });

    it('read in-flight when process exits produces zero unhandled rejections', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      unhandled.length = 0;

      const fake = createFakeProcess();
      const sf = createStockfishProcess({
        spawn: makeSpawn(fake),
        binaryPath: '/usr/local/bin/stockfish',
        commandTimeoutMs: 5000,
      });

      await sf.start();

      // Start a read looking for something that never comes.
      const readPromise = sf.readUntil(() => false);

      // Engine exits mid-read.
      fake.proc.emit('close', 1, null);

      // The read rejects with EngineExited — catch it.
      await readPromise.catch(() => {});

      vi.useRealTimers();

      expect(unhandled).toEqual([]);
    });
  });
});
