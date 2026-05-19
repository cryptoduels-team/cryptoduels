/**
 * Process spawn helpers for F2-P0 integration tests.
 *
 * Spawns child processes detached so they survive the parent (Playwright
 * globalSetup), and tracks their PIDs in a single file for clean teardown.
 */

import { type ChildProcess, spawn, type SpawnOptions } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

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

export async function waitForHttp(url: string, timeoutMs = 30_000): Promise<void> {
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
  throw new Error(`HTTP at ${url} not ready after ${timeoutMs}ms`);
}
