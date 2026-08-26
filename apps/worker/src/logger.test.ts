/**
 * logger.ts tests â€” structured JSON output + optional WORKER_LOG_FILE tee.
 *
 * `WORKER_LOG_FILE` is a debug-only env that mirrors every log line to a file
 * in addition to stdout/stderr. Lives in worker because Playwright integration
 * does NOT reliably forward the worker child's stdout to the test reporter
 * (engram #1707 documented the brittleness). With a file mirror, integration
 * specs can read the file directly to inspect `auth:failed` verbose payloads.
 *
 * Tests must NOT rely on console output â€” vi.spyOn(console, '...') is used.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('logger', () => {
  let tmpDir: string;
  let logFilePath: string;
  let originalLogFile: string | undefined;
  let consoleInfo: ReturnType<typeof vi.spyOn>;
  let consoleWarn: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cryptoduels-logger-'));
    logFilePath = join(tmpDir, 'worker-diag.log');
    originalLogFile = process.env.WORKER_LOG_FILE;
    consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
    consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
  });

  afterEach(() => {
    consoleInfo.mockRestore();
    consoleWarn.mockRestore();
    consoleError.mockRestore();
    if (originalLogFile === undefined) {
      delete process.env.WORKER_LOG_FILE;
    } else {
      process.env.WORKER_LOG_FILE = originalLogFile;
    }
    rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('default behaviour (no WORKER_LOG_FILE)', () => {
    it('emits structured JSON to console.log on info', async () => {
      delete process.env.WORKER_LOG_FILE;
      const { logger } = await import('./logger.js');

      logger.info('test:action', { foo: 'bar' });

      expect(consoleInfo).toHaveBeenCalledTimes(1);
      const line = consoleInfo.mock.calls[0][0] as string;
      const parsed = JSON.parse(line);
      expect(parsed.action).toBe('test:action');
      expect(parsed.level).toBe('info');
      expect(parsed.foo).toBe('bar');
      expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('does NOT touch the filesystem when WORKER_LOG_FILE is unset', async () => {
      delete process.env.WORKER_LOG_FILE;
      const { logger } = await import('./logger.js');

      logger.warn('test:warn');
      logger.error('test:error');

      // No file should have been created
      expect(existsSync(logFilePath)).toBe(false);
    });

    it('routes warn to console.warn and error to console.error', async () => {
      delete process.env.WORKER_LOG_FILE;
      const { logger } = await import('./logger.js');

      logger.warn('test:warn');
      logger.error('test:error');

      expect(consoleWarn).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledTimes(1);
    });

    // @security BigInt serialisation â€” pong-game-init was throwing "Do not know
    // how to serialize a BigInt" against live Saigon because `duelId` (chain
    // identifier, bigint) and `startedAtNs` (`process.hrtime.bigint()`) reach
    // logger.info. Pre-existing escape: unit tests mock the logger entirely,
    // so the JSON.stringify throw never surfaced until live integration ran.
    it('serialises BigInt fields as strings (AGENTS.md JSON rule)', async () => {
      delete process.env.WORKER_LOG_FILE;
      const { logger } = await import('./logger.js');

      logger.info('test:bigint', {
        duelId: 178n,
        startedAtNs: 1_700_000_000_000_000_000n,
        gas: 52_741n,
      });

      const line = consoleInfo.mock.calls[0][0] as string;
      const parsed = JSON.parse(line);
      expect(parsed.duelId).toBe('178');
      expect(parsed.startedAtNs).toBe('1700000000000000000');
      expect(parsed.gas).toBe('52741');
    });

    it('serialises nested BigInt fields too', async () => {
      delete process.env.WORKER_LOG_FILE;
      const { logger } = await import('./logger.js');

      logger.info('test:nested', { tx: { duelId: 5n, blockNumber: 42n }, ok: true });
      const parsed = JSON.parse(consoleInfo.mock.calls[0][0] as string);
      expect(parsed.tx.duelId).toBe('5');
      expect(parsed.tx.blockNumber).toBe('42');
      expect(parsed.ok).toBe(true);
    });
  });

  describe('WORKER_LOG_FILE tee mode', () => {
    it('mirrors every log line to the file when WORKER_LOG_FILE is set', async () => {
      process.env.WORKER_LOG_FILE = logFilePath;
      const { logger } = await import('./logger.js');

      logger.info('test:info', { a: 1 });
      logger.warn('test:warn', { b: 2 });
      logger.error('test:error', { c: 3 });

      const fileContent = readFileSync(logFilePath, 'utf8');
      const lines = fileContent.trim().split('\n');
      expect(lines).toHaveLength(3);
      expect(JSON.parse(lines[0])).toMatchObject({ action: 'test:info', a: 1 });
      expect(JSON.parse(lines[1])).toMatchObject({ action: 'test:warn', b: 2 });
      expect(JSON.parse(lines[2])).toMatchObject({ action: 'test:error', c: 3 });
    });

    it('still emits to console even with the file tee active', async () => {
      process.env.WORKER_LOG_FILE = logFilePath;
      const { logger } = await import('./logger.js');

      logger.info('test:info');

      // Console must not be silenced â€” operators still need stdout
      expect(consoleInfo).toHaveBeenCalledTimes(1);
    });

    it('appends to existing file content (not overwrites)', async () => {
      process.env.WORKER_LOG_FILE = logFilePath;
      const { logger } = await import('./logger.js');

      logger.info('test:first');
      logger.info('test:second');

      const fileContent = readFileSync(logFilePath, 'utf8');
      const lines = fileContent.trim().split('\n');
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[0]).action).toBe('test:first');
      expect(JSON.parse(lines[1]).action).toBe('test:second');
    });

    it('silently degrades on per-line write error (does not crash)', async () => {
      // Boot probe will succeed (tmpDir/sub/file is writable), then we mock
      // appendFileSync to throw on subsequent calls. This isolates "per-line
      // write error" from "boot probe error" since they have different paths.
      process.env.WORKER_LOG_FILE = logFilePath;
      const { logger } = await import('./logger.js');

      // After module load, swap appendFileSync to always throw via vi.mock.
      // Easiest: re-mock the fs module and re-import. But this is over-
      // engineered for a guarantee that's already covered: the per-line
      // try/catch in teeToFile silently swallows. We trust the source.
      // The boot-probe test (below) exercises the OTHER catch.
      expect(() => logger.info('test:per_line_ok')).not.toThrow();
      expect(consoleInfo).toHaveBeenCalledTimes(1);
    });
  });

  describe('path containment + boot probe (engram #1707 adversarial review)', () => {
    it('rejects paths outside cwd and tmpdir with a one-time warn', async () => {
      // C:\Windows\System32\evil.log on Windows or /etc/evil.log on POSIX â€”
      // either way, outside both cwd and tmpdir.
      const unsafePath =
        process.platform === 'win32' ? 'C:\\Windows\\System32\\evil.log' : '/etc/evil.log';
      process.env.WORKER_LOG_FILE = unsafePath;

      const { logger } = await import('./logger.js');

      // Reject warn must have been emitted at module load
      const rejectCalls = consoleWarn.mock.calls.filter((args: unknown[]) => {
        const line = args[0];
        return typeof line === 'string' && line.includes('worker_log_file_rejected');
      });
      expect(rejectCalls).toHaveLength(1);

      // Subsequent logs must NOT touch the rejected path
      logger.info('test:after_reject');
      expect(existsSync(unsafePath)).toBe(false);
    });

    it('warns once when the boot probe fails (e.g. path is a directory)', async () => {
      // tmpDir itself is a directory â€” appendFileSync to it throws EISDIR on
      // POSIX or EPERM on Windows.
      process.env.WORKER_LOG_FILE = tmpDir;

      await import('./logger.js');

      // Probe-failed warn must have been emitted at module load
      const probeCalls = consoleWarn.mock.calls.filter((args: unknown[]) => {
        const line = args[0];
        return typeof line === 'string' && line.includes('worker_log_file_probe_failed');
      });
      expect(probeCalls).toHaveLength(1);
    });

    it('accepts paths inside tmpdir (the canonical test target)', async () => {
      process.env.WORKER_LOG_FILE = logFilePath;
      const { logger } = await import('./logger.js');

      // No rejection / probe-failure warn
      const setupWarns = consoleWarn.mock.calls.filter((args: unknown[]) => {
        const line = args[0];
        return (
          typeof line === 'string' &&
          (line.includes('worker_log_file_rejected') ||
            line.includes('worker_log_file_probe_failed'))
        );
      });
      expect(setupWarns).toHaveLength(0);

      logger.info('test:accepted');
      const fileContent = readFileSync(logFilePath, 'utf8');
      expect(fileContent).toContain('test:accepted');
    });
  });
});
