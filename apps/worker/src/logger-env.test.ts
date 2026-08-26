/**
 * logger environment context â€” RED tests.
 *
 * logging-best-practices skill (Â§4 Environment Characteristics) mandates
 * that every log event carries deployment context: version, commit hash,
 * region, and instance identifier. This enables correlating issues with
 * deployments and identifying region-specific problems.
 *
 * Current codebase: the logger emits { action, level, timestamp, ...details }
 * with ZERO environment fields. These tests verify the DESIRED state.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// â”€â”€ Required environment fields â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// These are the fields logging-best-practices mandates on every log line.

const REQUIRED_ENV_FIELDS = [
  'version',
  'commit',
  'region',
  'instance',
] as const;

describe('logger â€” environment context', () => {
  let tmpDir: string;
  let logFilePath: string;
  let originalLogFile: string | undefined;
  let consoleInfo: ReturnType<typeof vi.spyOn>;
  let consoleWarn: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cryptoduels-logger-env-'));
    logFilePath = join(tmpDir, 'worker-env.log');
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

  function parseLastLogEntry(): Record<string, unknown> {
    const line = consoleInfo.mock.calls[0][0] as string;
    return JSON.parse(line);
  }

  function parseLastErrorEntry(): Record<string, unknown> {
    const line = consoleError.mock.calls[0][0] as string;
    return JSON.parse(line);
  }

  function parseLastWarnEntry(): Record<string, unknown> {
    const line = consoleWarn.mock.calls[0][0] as string;
    return JSON.parse(line);
  }

  // â”€â”€ RED: env fields MUST be present on every log level â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  it('includes version, commit, region, and instance on info logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:action', { playerId: '0xAlice' });

    const entry = parseLastLogEntry();

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on warn logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.warn('test:warn', { playerId: '0xAlice' });

    const entry = parseLastWarnEntry();

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on error logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.error('test:error', { playerId: '0xAlice' });

    const entry = parseLastErrorEntry();

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on debug logs', async () => {
    process.env.WORKER_LOG_LEVEL = 'debug';
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.debug('test:debug', { playerId: '0xAlice' });

    const entry = parseLastLogEntry();

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  // â”€â”€ RED: env fields must be stable across calls â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  it('reuses the same version value across multiple log calls', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:first', { seq: 1 });
    logger.info('test:second', { seq: 2 });

    const entry1 = JSON.parse(consoleInfo.mock.calls[0][0] as string);
    const entry2 = JSON.parse(consoleInfo.mock.calls[1][0] as string);

    expect(entry1.version).toBe(entry2.version);
  });

  it('reuses the same instance across multiple log calls', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:first', { seq: 1 });
    logger.info('test:second', { seq: 2 });

    const entry1 = JSON.parse(consoleInfo.mock.calls[0][0] as string);
    const entry2 = JSON.parse(consoleInfo.mock.calls[1][0] as string);

    expect(entry1.instance).toBe(entry2.instance);
  });

  // â”€â”€ RED: env fields must be present even when details override them â”€

  it('does NOT allow caller details to overwrite env fields', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    // Caller accidentally (or maliciously) passes a 'version' key
    // â€” the logger must not let it clobber the environment context.
    logger.info('test:clobber', { version: 'caller-version', commit: 'caller-commit' });

    const entry = parseLastLogEntry();

    // Must have env-provided version, NOT the caller's value
    expect(entry.version).not.toBe('caller-version');
    expect(entry.commit).not.toBe('caller-commit');
  });

  // â”€â”€ RED: environment context in WORKER_LOG_FILE tee â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  it('includes env fields when WORKER_LOG_FILE tee is active', async () => {
    process.env.WORKER_LOG_FILE = logFilePath;
    const { logger } = await import('./logger.js');

    logger.info('test:tee', { playerId: '0xAlice' });

    const fileContent = require('node:fs').readFileSync(logFilePath, 'utf8');
    const entry = JSON.parse(fileContent.trim());

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });
});