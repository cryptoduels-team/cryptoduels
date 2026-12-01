// ci-local.spawn.mjs — process lifecycle for ci:local stages
// (spawn, watchdog, tree-kill, orphaned-pipe backstop).

import { spawn } from 'node:child_process';

export const DEFAULT_STAGE_TIMEOUT_MS = 1_200_000; // 20 min
const BACKSTOP_MS = 2_000;

/**
 * Kill a spawned stage tree: the whole process group on POSIX, the process
 * tree via taskkill on Windows — child.kill() would only take out the shell
 * wrapper and orphan the tool tree.
 *
 * @param {import('node:child_process').ChildProcess} child
 */
function killTree(child) {
  if (process.platform === 'win32') {
    // /T takes the tree, /F forces: the wrapper's children must not outlive
    // the watchdog. Fire-and-forget: the stage outcome is the watchdog's.
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    // The child leads its own process group (detached on POSIX), so -pid
    // reaches the wrapper and everything it started.
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already dead, or not a group leader: fall back to the wrapper alone.
    try {
      child.kill('SIGTERM');
    } catch {
      // The child is already gone; the 'exit' handler settles the stage.
    }
  }
}

/**
 * Settle a spawned child on 'close' (the stdio-drained barrier), never on
 * 'exit': 'exit' fires before stdio drains, and settling there would drop
 * the last chunk. A killed child whose pipes outlive the process never fires
 * 'close' on its own: a signalled exit destroys the streams (destroy
 * guarantees 'close'), and a bounded BACKSTOP_MS unref'd backstop — armed at
 * 'exit', never while the child is still running — covers any other
 * orphaned-pipe case.
 *
 * @param {import('node:child_process').ChildProcess} child
 * @param {(chunk: Buffer) => void} push — called with stdout/stderr chunks
 * @returns {Promise<void>}
 *   Resolves on exit code 0; rejects otherwise with
 *   `Error & { signal: string | null, exitCode: number | null, killedByWatchdog?: boolean }`.
 *   `killedByWatchdog` is stamped by spawnWithWatchdog when the kill came
 *   from the watchdog.
 */
function waitChild(child, push) {
  return new Promise((resolvePromise, rejectPromise) => {
    let outcome = null;
    let settled = false;
    let backstop;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (backstop !== undefined) clearTimeout(backstop);
      if (err === null) resolvePromise();
      else rejectPromise(err);
    };
    child.stdout.on('data', (c) => push(c));
    child.stderr.on('data', (c) => push(c));
    child.on('exit', (code, signal) => {
      if (code !== 0) {
        const err = new Error(signal ? `killed by ${signal}` : `exit ${code}`);
        err.signal = signal;
        err.exitCode = code;
        outcome = err;
        if (signal) {
          // A signalled exit (SIGKILL, watchdog) may leave the pipes open
          // forever; destroying them forces the 'close' barrier.
          child.stdout.destroy();
          child.stderr.destroy();
        }
      }
      // 'close' is still outstanding: a bounded backstop so an orphaned
      // pipe (whatever the exit type) cannot hang the pool. Armed here,
      // not at spawn: destroying streams of a still-running child would
      // truncate its output.
      backstop = setTimeout(() => {
        child.stdout.destroy();
        child.stderr.destroy();
      }, BACKSTOP_MS);
      backstop.unref();
    });
    child.on('close', () => finish(outcome));
    child.on('error', (err) => finish(err));
  });
}

/**
 * Spawn a stage command with its per-stage watchdog: the kill reaches the
 * whole tree (killTree), and the resulting error is stamped
 * `killedByWatchdog` so callers gate on the flag instead of inferring the
 * kill from exitCode/signal (a taskkilled Windows wrapper exits with a real
 * code and no signal).
 *
 * @param {string} cmd — shell command line from the frozen stage table
 * @param {string} cwd — working directory
 * @param {number} timeoutMs — watchdog budget in ms
 * @param {(chunk: Buffer) => void} push
 * @returns {{ child: import('node:child_process').ChildProcess, done: Promise<void> }}
 *   `done` rejects with the waitChild error shape, plus `killedByWatchdog`
 *   true and a watchdog-named message when the watchdog fired.
 */
export function spawnWithWatchdog(cmd, cwd, timeoutMs, push) {
  // One shell string, not a hand-rolled split: `cmd` is a literal from the
  // frozen stage table (ci-local.stages.mjs), and splitting on spaces broke
  // every quoted argument and every `&&` chain. The rule matches any
  // non-literal command; no external input reaches `cmd`.
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
  const child = spawn(cmd, {
    cwd,
    shell: true,
    // POSIX only: the child leads its own process group so the watchdog can
    // kill the whole tree; detached means something different on Windows.
    detached: process.platform !== 'win32',
  });
  let fired = false;
  const watchdog = setTimeout(() => {
    fired = true;
    killTree(child);
  }, timeoutMs);
  watchdog.unref();
  const done = waitChild(child, push).then(
    () => {
      clearTimeout(watchdog);
    },
    (err) => {
      clearTimeout(watchdog);
      if (fired) {
        // Stamp the flag and give the kill a platform-neutral name: a
        // taskkilled Windows wrapper reports a bare exit code, so the
        // message would not name the watchdog otherwise.
        err.killedByWatchdog = true;
        err.message = `watchdog: killed the stage process tree after ${timeoutMs}ms (child: ${err.message})`;
      }
      throw err;
    },
  );
  return { child, done };
}
