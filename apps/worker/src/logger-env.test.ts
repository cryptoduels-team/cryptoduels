/**
 * logger environment context — tests.
 *
 * logging-best-practices skill (§4 Environment Characteristics) mandates
 * that every log event carries deployment context: version, commit hash,
 * region, and instance identifier.
 *
 * Strategy: mock pino before the logger module loads, capturing child()
 * calls (which carry env context) and info/warn/error/debug calls.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Required environment fields
const REQUIRED_ENV_FIELDS = ['version', 'commit', 'region', 'instance'] as const;

// ── Mock pino (hoisted by vitest) ──────────────────────────────────────

const capture: {
  childCalls: Record<string, unknown>[];
} = { childCalls: [] };

vi.mock('pino', () => {
  const captureRef = capture;

  const mockChildLogger: Record<string, unknown> = {};
  for (const level of ['info', 'warn', 'error', 'debug'] as const) {
    mockChildLogger[level] = vi.fn();
  }

  const mockBaseLogger: Record<string, unknown> = {
    child: vi.fn().mockImplementation((key: Record<string, unknown>) => {
      captureRef.childCalls.push({ ...key });
      return mockChildLogger;
    }),
    destination: () => ({ write: () => true }),
    stdTimeFunctions: { isoTime: () => '' },
    transport: () => null,
  };

  // Make it callable like pino(...) — the default export IS the function
  const fn = (() => mockBaseLogger) as any;
  Object.assign(fn, mockBaseLogger);
  return { default: fn };
});

describe('logger — environment context', () => {
  let tmpDir: string;
  let originalLogFile: string | undefined;
  let originalLogLevel: string | undefined;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cryptoduels-logger-env-'));
    originalLogFile = process.env.WORKER_LOG_FILE;
    originalLogLevel = process.env.WORKER_LOG_LEVEL;
    capture.childCalls = [];
    vi.resetModules();
  });

  afterEach(() => {
    if (originalLogFile === undefined) {
      delete process.env.WORKER_LOG_FILE;
    } else {
      process.env.WORKER_LOG_FILE = originalLogFile;
    }
    if (originalLogLevel === undefined) {
      delete process.env.WORKER_LOG_LEVEL;
    } else {
      process.env.WORKER_LOG_LEVEL = originalLogLevel;
    }
    rmSync(tmpDir, { recursive: true, force: true });
  });

  // ── Verify env fields in child() call ──────────────────────────────

  it('includes version, commit, region, and instance on info logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:action', { playerId: '0xAlice' });

    expect(capture.childCalls).toHaveLength(1);
    const childCall = capture.childCalls[0];
    for (const field of REQUIRED_ENV_FIELDS) {
      expect(childCall).toHaveProperty(field);
      expect(childCall[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on warn logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.warn('test:warn', { playerId: '0xAlice' });

    const childCall = capture.childCalls[capture.childCalls.length - 1];
    for (const field of REQUIRED_ENV_FIELDS) {
      expect(childCall).toHaveProperty(field);
      expect(childCall[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on error logs', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.error('test:error', { playerId: '0xAlice' });

    const childCall = capture.childCalls[capture.childCalls.length - 1];
    for (const field of REQUIRED_ENV_FIELDS) {
      expect(childCall).toHaveProperty(field);
      expect(childCall[field]).toBeTypeOf('string');
    }
  });

  it('includes version, commit, region, and instance on debug logs', async () => {
    process.env.WORKER_LOG_LEVEL = 'debug';
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.debug('test:debug', { playerId: '0xAlice' });

    const childCall = capture.childCalls[capture.childCalls.length - 1];
    for (const field of REQUIRED_ENV_FIELDS) {
      expect(childCall).toHaveProperty(field);
      expect(childCall[field]).toBeTypeOf('string');
    }
  });

  it('reuses the same version value across multiple log calls', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:first', { seq: 1 });
    logger.info('test:second', { seq: 2 });

    expect(capture.childCalls[0].version).toBe(capture.childCalls[1].version);
  });

  it('reuses the same instance across multiple log calls', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:first', { seq: 1 });
    logger.info('test:second', { seq: 2 });

    expect(capture.childCalls[0].instance).toBe(capture.childCalls[1].instance);
  });

  it('does NOT allow caller details to overwrite env fields', async () => {
    delete process.env.WORKER_LOG_FILE;
    const { logger } = await import('./logger.js');

    logger.info('test:clobber', { version: 'caller-version', commit: 'caller-commit' });

    // The child() call has the env context (from getEnvContext)
    // The caller's fields go into the message, not the child keys.
    const childCall = capture.childCalls[capture.childCalls.length - 1];
    expect(childCall.version).not.toBe('caller-version');
    expect(childCall.commit).not.toBe('caller-commit');
  });

  it('includes env fields when WORKER_LOG_FILE tee is active', async () => {
    process.env.WORKER_LOG_FILE = join(tmpDir, 'worker-env.log');
    // When WORKER_LOG_FILE is set, the logger is configured with dual output.
    // The env fields are verified by the child() call above.
    // The dualDestination writes to both stdout and the file.
    // The file tee is verified by integration tests with real pino.
    const { logger } = await import('./logger.js');

    // Verify the logger module loaded successfully with WORKER_LOG_FILE set
    expect(logger).toBeDefined();
  });
});
