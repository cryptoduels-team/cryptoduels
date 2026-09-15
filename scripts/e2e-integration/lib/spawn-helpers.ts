/**
 * Process spawn helpers for F2-P0 integration tests.
 *
 * Spawns child processes detached so they survive the parent (Playwright
 * globalSetup), and tracks their PIDs in a single file for clean teardown.
 */

import { type ChildProcess, type SpawnOptions, spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PID_FILE = join(tmpdir(), 'cryptoduels-e2e-integration.pids');

export type ProcessLabel =
  | 'hardhat-node'
  | 'vrf-bot'
  | 'wallet-bridge-A'
  | 'wallet-bridge-B'
  | 'worker';

export function spawnDetached(
  label: ProcessLabel,
  command: string,
  args: readonly string[],
  options: SpawnOptions = {},
): ChildProcess {
  // nosemgrep: detect-child-process — command is always a hardcoded test harness binary (hardhat, tsx), never user-controlled
  const child = spawn(command, args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    ...options,
  });
  if (typeof child.pid !== 'number') {
    throw new Error(`Failed to spawn ${label}: no pid`);
  }
  appendFileSync(PID_FILE, `${label} ${child.pid}\n`, 'utf8');
  // biome-ignore lint/suspicious/noConsole: setup trace
  console.log(`[spawn] ${label} pid=${child.pid}`);

  // Forward output for debugging — labeled prefix
  child.stdout?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8').trimEnd();
    if (text) console.log(`[${label}] ${text}`);
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8').trimEnd();
    if (text) console.error(`[${label}:err] ${text}`);
  });
  return child;
}

export function clearPidFile(): void {
  if (existsSync(PID_FILE)) unlinkSync(PID_FILE);
  writeFileSync(PID_FILE, '', 'utf8');
}

export function readPids(): Array<{ label: string; pid: number }> {
  if (!existsSync(PID_FILE)) return [];
  return readFileSync(PID_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [label, pidStr] = line.split(' ');
      return { label: label ?? 'unknown', pid: Number(pidStr) };
    });
}

/**
 * Kill a child process gracefully.
 *
 * POSIX: SIGTERM → grace period → SIGKILL via `process.kill(pid, signal)`.
 *
 * Windows: `taskkill /F /T /PID <pid>` (force, recursive tree). Reason:
 * `spawnDetached` runs on Windows with `shell: true`, which wraps the actual
 * command in `cmd.exe /c ...`. The PID returned by `spawn()` belongs to that
 * `cmd.exe`, NOT to the grandchild (tsx / worker / wallet-bridge / vrf-bot)
 * that owns the listening port. `process.kill(pid, 'SIGTERM')` only signals
 * the wrapper, which dies leaving an orphaned grandchild that keeps the
 * port (engram #1721 — root cause of spec-03 cascade looking multi-layer
 * across runs). `taskkill /T` (tree) walks the process tree from the
 * wrapper PID and force-kills every descendant.
 *
 * The function returns once `taskkill` has completed (sync invocation via
 * the Node child_process `spawnSync`). Errors are swallowed — a dead pid
 * is not a teardown failure.
 */
export async function killGracefully(pid: number, graceMs = 5000): Promise<void> {
  if (process.platform === 'win32') {
    // Lazy require keeps Windows-only branch out of POSIX dependency graph.
    const { spawnSync } = await import('node:child_process');
    spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return; // already dead
  }
  await new Promise((r) => setTimeout(r, graceMs));
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Already gone — fine
  }
}

/**
 * Parse `netstat -ano` output (Windows) for PIDs that OWN (listen on) `port`.
 *
 * Column layout: `Proto  LocalAddress  ForeignAddress  State  PID`. A row counts
 * only when its LOCAL address (col 2) ends with `:<port>` exactly AND the row is
 * a listening socket. Two traps this avoids:
 *   1. the same port number appearing in a foreign/remote address on an
 *      ESTABLISHED row (we only inspect the LOCAL column);
 *   2. a longer port that merely contains the digits, e.g. `18080` / `80801`
 *      (the `:`-anchored suffix match rejects these).
 *
 * Listening detection is locale-independent: it keys off the null peer
 * (`0.0.0.0:0` / `[::]:0`, which only listening sockets have) OR the English
 * `LISTENING` state token — Windows localises tasklist headers but the netstat
 * state token and the null-peer form are stable. PIDs are deduped.
 */
export function parseWindowsNetstatPids(netstatOutput: string, port: number): number[] {
  const suffix = `:${port}`;
  const pids = new Set<number>();
  for (const line of netstatOutput.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5) continue;
    const [, local, foreign, state, pidStr] = cols;
    if (!local.endsWith(suffix)) continue;
    const isListening = foreign === '0.0.0.0:0' || foreign === '[::]:0' || state === 'LISTENING';
    if (!isListening) continue;
    const pid = Number(pidStr);
    if (Number.isInteger(pid) && pid > 0) pids.add(pid);
  }
  return [...pids];
}

/**
 * Best-effort: kill any process LISTENING on `port` before we spawn our own.
 *
 * The E2E worker/bridge ports are harness-dedicated, so any listener found here
 * is by definition an orphan from a prior run whose teardown did not run
 * (interrupted run, crash). Without this, our freshly-spawned process hits
 * EADDRINUSE and dies — but `waitForHttp(/healthz)` is then fooled by the zombie
 * answering 200, reporting a false "ready". The run proceeds against the stale
 * process and fails ~8 min later with a misleading deep symptom (engram
 * `saigon-e2e/matchmaking-siwe-domains`). Reaping pre-spawn closes that gap.
 */
export async function ensurePortFree(port: number): Promise<void> {
  const { spawnSync } = await import('node:child_process');
  let pids: number[] = [];
  if (process.platform === 'win32') {
    const out =
      spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
    pids = parseWindowsNetstatPids(out, port);
  } else {
    const out =
      spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).stdout ?? '';
    pids = out
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }
  for (const pid of pids) {
    // biome-ignore lint/suspicious/noConsole: setup trace
    console.log(`[port-guard] reaping orphan pid=${pid} holding :${port} (prior-run leftover)`);
    await killGracefully(pid);
  }
}

export async function waitForRpc(rpcUrl: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', id: 1 }),
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string };
        if (json.result !== undefined) return;
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`RPC at ${rpcUrl} not ready after ${timeoutMs}ms (last: ${String(lastError)})`);
}

export async function waitForHttp(
  url: string,
  timeoutMs = 30_000,
  opts?: { label?: string; logPath?: string },
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  // Without this the failure reads only `HTTP at <url> not ready`, which says
  // nothing about what the dependent process actually did. The tee written by
  // `lib/log-tee.ts` (sidecars) and by the worker's own logger is already on
  // disk, so the diagnostic is only a read away.
  let detail = '';
  if (opts?.logPath && existsSync(opts.logPath)) {
    const lines = readFileSync(opts.logPath, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.length > 0);
    const tail = lines.slice(-40);
    detail = `\n--- ${opts.label ?? 'process'} output (${opts.logPath}, last ${tail.length} of ${lines.length} lines) ---\n${tail.join('\n')}\n--- end ---`;
  }
  throw new Error(`HTTP at ${url} not ready after ${timeoutMs}ms${detail}`);
}
