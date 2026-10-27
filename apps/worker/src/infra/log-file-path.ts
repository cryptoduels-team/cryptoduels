/**
 * Where the worker writes its log file, and whether that path is safe.
 *
 * `WORKER_LOG_FILE` comes from the environment, so it is untrusted input: without
 * a check it would let a misconfiguration (or an injected env var) point the log
 * tee at an arbitrary path — overwriting a config file, or writing into a
 * directory the process should not touch. The path is therefore accepted only
 * when it resolves inside the working directory or the OS temp directory, and only
 * when a probe write succeeds.
 *
 * Extracted from `logger.ts` so the logger module stays inside the file-size cap
 * and this rule is testable on its own.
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

/**
 * Resolve and validate `WORKER_LOG_FILE`. Returns the absolute path when the env
 * is set, resolves inside an allowed root (cwd or tmpdir), AND a probe write
 * succeeds. Returns undefined otherwise, with a one-time structured warning.
 */
export function resolveLogFilePath(): string | undefined {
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
