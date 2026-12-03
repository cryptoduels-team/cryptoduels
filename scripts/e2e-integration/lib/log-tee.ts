/**
 * Stdout/stderr tee for E2E integration scripts (wallet-bridge, vrf-bot).
 *
 * Why this exists: Playwright's `globalSetup` spawns children with
 * `shell: true + detached: true + stdio: pipe` on Windows. The pipe is
 * connected to the `cmd.exe` wrapper, NOT the grandchild — so the parent's
 * `child.stdout.on('data', ...)` never sees the child's output. Effect:
 * EVERY `[label] ...` line is invisible in the Playwright test reporter.
 *
 * Mirror of `apps/worker/src/logger.ts` `resolveLogFilePath()` design:
 *   - Path containment to `cwd` or `tmpdir` (env-injection defence).
 *   - Boot probe: if first write fails, disable tee and warn once.
 *   - Silent per-line degrade — diagnostic tee must NEVER crash the child.
 *
 * Usage at the very top of a script:
 *   import { installLogTee } from './lib/log-tee';
 *   installLogTee('WALLET_BRIDGE_LOG_FILE');
 *
 * After installation, every `console.log` / `console.error` call mirrors
 * the formatted line to the file in addition to the original stream.
 */

import { appendFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const PATH_SEP = process.platform === 'win32' ? '\\' : '/';

function isInsideRoot(target: string, root: string): boolean {
  if (target === root) return true;
  const rootWithSep = root.endsWith(PATH_SEP) ? root : root + PATH_SEP;
  return target.startsWith(rootWithSep);
}

function resolveTeePath(rawPath: string): string | undefined {
  const resolved = resolve(rawPath);
  const cwd = resolve(process.cwd());
  const tmp = resolve(tmpdir());

  if (!isInsideRoot(resolved, cwd) && !isInsideRoot(resolved, tmp)) {
    process.stderr.write(
      `[log-tee] WORKER_LOG_FILE rejected: path outside safe roots (cwd=${cwd}, tmp=${tmp}, got=${resolved})\n`,
    );
    return undefined;
  }

  try {
    const stats = statSync(resolved, { throwIfNoEntry: false });
    if (stats?.isDirectory()) {
      process.stderr.write(`[log-tee] path is a directory, tee disabled: ${resolved}\n`);
      return undefined;
    }
    // Probe write: catches read-only mounts and permission errors at boot.
    appendFileSync(resolved, '', 'utf8');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[log-tee] probe write failed (${msg}), tee disabled: ${resolved}\n`);
    return undefined;
  }

  return resolved;
}

function formatArgs(args: readonly unknown[]): string {
  // Match Node's default console behaviour: stringify with spaces between
  // arguments. Errors get their `stack`; objects get JSON; primitives are
  // coerced. Sufficient for diagnostic tee — not a full util.format clone.
  return args
    .map((arg) => {
      if (arg instanceof Error) return arg.stack ?? arg.message;
      if (typeof arg === 'object' && arg !== null) {
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    })
    .join(' ');
}

/**
 * Install a tee on `console.log` and `console.error` that mirrors each call
 * to the file at `process.env[envVar]` (when set, validated, and writable).
 *
 * Idempotent: subsequent installs replace the previous tee (the last call
 * wins). Scripts call this exactly once at startup; the idempotency only
 * protects against pathological double-imports.
 */
export function installLogTee(envVar: string): void {
  const raw = process.env[envVar]?.trim();
  if (!raw) return;

  const resolved = resolveTeePath(raw);
  if (!resolved) return;
  const path: string = resolved;

  const origLog = console.log.bind(console);
  const origErr = console.error.bind(console);

  function teeLine(args: readonly unknown[]): void {
    try {
      appendFileSync(path, `${formatArgs(args)}\n`, 'utf8');
    } catch {
      // Silent: diagnostic file must never crash the process.
    }
  }

  // Tee runs BEFORE the original stream — durable file write must succeed
  // even when stdout/stderr is broken. On Windows the `shell: true + detached`
  // wrapper pipes can throw `EPIPE` on `process.stdout.write`; doing tee
  // second loses the line non-deterministically. Swallow any origLog/origErr
  // exception so the diagnostic file is the source of truth.
  console.log = (...args: unknown[]): void => {
    teeLine(args);
    try {
      origLog(...args);
    } catch {
      // EPIPE or any other stdout failure — file already has the line.
    }
  };
  console.error = (...args: unknown[]): void => {
    teeLine(args);
    try {
      origErr(...args);
    } catch {
      // EPIPE or any other stderr failure — file already has the line.
    }
  };
}
