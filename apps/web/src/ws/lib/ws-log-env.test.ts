/**
 * ws-log environment context — RED tests.
 *
 * logging-best-practices skill (§4 Environment Characteristics) mandates
 * that every log event carries deployment context: version, commit hash,
 * region, and instance identifier. This applies to ALL services including
 * the web frontend's WebSocket log helper.
 *
 * Current codebase: wsLog emits { action, ...fields } with ZERO env fields.
 * These tests verify the DESIRED state.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Required environment fields ────────────────────────────────────────

const REQUIRED_ENV_FIELDS = [
  'version',
  'commit',
  'region',
  'instance',
] as const;

describe('wsLog — environment context', () => {
  let consoleLog: ReturnType<typeof vi.spyOn>;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleInfo: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.resetModules();
  });

  afterEach(() => {
    consoleLog.mockRestore();
    consoleError.mockRestore();
    consoleInfo.mockRestore();
  });

  function parseLastConsoleEntry(target: typeof consoleLog): Record<string, unknown> {
    const call = target.mock.calls[0]?.[0];
    if (typeof call !== 'string') {
      throw new Error('Expected JSON string on console');
    }
    return JSON.parse(call);
  }

  // ── RED: env fields MUST be present on every severity ───────────────

  it('includes env fields on default (error) severity', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog('test:error', { type: 'invalid_payload' });

    const entry = parseLastConsoleEntry(consoleError);

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  it('includes env fields on info severity', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog.info('test:info', { type: 'match_transition' });

    const entry = parseLastConsoleEntry(consoleInfo);

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  it('includes env fields on explicit error severity', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog.error('test:explicit_error', { type: 'auth_failure' });

    const entry = parseLastConsoleEntry(consoleError);

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  // ── RED: env fields must be stable across calls ─────────────────────

  it('reuses the same version value across multiple calls', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog.info('test:first', { seq: 1 });
    wsLog.info('test:second', { seq: 2 });

    const entry1 = JSON.parse(consoleInfo.mock.calls[0][0] as string);
    const entry2 = JSON.parse(consoleInfo.mock.calls[1][0] as string);

    expect(entry1.version).toBe(entry2.version);
  });

  it('reuses the same instance across multiple calls', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog.error('test:first', { seq: 1 });
    wsLog.error('test:second', { seq: 2 });

    const entry1 = JSON.parse(consoleError.mock.calls[0][0] as string);
    const entry2 = JSON.parse(consoleError.mock.calls[1][0] as string);

    expect(entry1.instance).toBe(entry2.instance);
  });

  // ── RED: env fields must be present even with no fields argument ────

  it('includes env fields when fields object is omitted', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog('test:no_fields');

    const entry = parseLastConsoleEntry(consoleError);

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });

  // ── RED: env fields must be present when fields object is empty ─────

  it('includes env fields when fields is empty object', async () => {
    const { wsLog } = await import('../lib/ws-log.js');

    wsLog('test:empty_fields', {});

    const entry = parseLastConsoleEntry(consoleError);

    for (const field of REQUIRED_ENV_FIELDS) {
      expect(entry).toHaveProperty(field);
      expect(entry[field]).toBeTypeOf('string');
    }
  });
});