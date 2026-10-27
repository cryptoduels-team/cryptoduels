/**
 * `WORKER_LOG_FILE` comes from the environment, so it is untrusted input: without
 * the guard a misconfiguration (or an injected env var) could point the log tee at
 * an arbitrary path — overwriting a config file, or writing where the process
 * should not touch. The path is accepted only inside the working directory or the
 * OS temp directory, and only when a probe write succeeds.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveLogFilePath } from './log-file-path.js';

describe('resolveLogFilePath', () => {
  let tmpDir: string;
  let original: string | undefined;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cryptoduels-logpath-'));
    original = process.env.WORKER_LOG_FILE;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    if (original === undefined) delete process.env.WORKER_LOG_FILE;
    else process.env.WORKER_LOG_FILE = original;
    vi.restoreAllMocks();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns undefined when the env var is unset', () => {
    delete process.env.WORKER_LOG_FILE;

    expect(resolveLogFilePath()).toBeUndefined();
  });

  it('returns undefined when the env var is blank', () => {
    process.env.WORKER_LOG_FILE = '   ';

    expect(resolveLogFilePath()).toBeUndefined();
  });

  it('accepts a path inside the OS temp directory', () => {
    const target = join(tmpDir, 'worker.log');
    process.env.WORKER_LOG_FILE = target;

    expect(resolveLogFilePath()).toBe(resolve(target));
  });

  it('rejects a path outside the working directory and the temp directory', () => {
    // The traversal is the point: an env var must not be able to escape the
    // allowed roots, however it is spelled.
    process.env.WORKER_LOG_FILE = resolve(tmpDir, '../../../../etc/definitely-outside.log');

    expect(resolveLogFilePath()).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('logger:worker_log_file_rejected'),
    );
  });

  it('rejects a path that is a directory', () => {
    process.env.WORKER_LOG_FILE = tmpDir;

    expect(resolveLogFilePath()).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('path_is_directory'));
  });

  it('rejects a path it cannot write to, instead of failing later', () => {
    // A regular file where a directory is expected makes the probe write fail on
    // every platform, which is the case a startup must catch, not the log path.
    const blocker = join(tmpDir, 'blocker');
    writeFileSync(blocker, '');
    process.env.WORKER_LOG_FILE = join(blocker, 'nested.log');

    expect(resolveLogFilePath()).toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('logger:worker_log_file_probe_failed'),
    );
  });
});
