/**
 * Deploy log shape — the deploy scripts and the worker must emit the same JSON
 * shape, otherwise one aggregator (or one `jq` recipe) cannot read both.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { deployLog } from '../rocketh/deploy-log.js';

const original = console.error;
const captured: string[] = [];

function capture(): void {
  captured.length = 0;
  console.error = (line?: unknown) => {
    captured.push(String(line));
  };
}

afterEach(() => {
  console.error = original;
});

describe('deployLog', () => {
  it('emits exactly one line of valid JSON with the platform shape', () => {
    capture();
    deployLog('granted DEFAULT_ADMIN_ROLE', { timelockAddress: '0xdead' });
    assert.equal(captured.length, 1);
    assert.equal(captured[0].includes('\n'), false, 'must be a single line');

    const parsed = JSON.parse(captured[0]) as Record<string, unknown>;
    assert.equal(parsed.action, 'granted DEFAULT_ADMIN_ROLE');
    assert.equal(parsed.level, 30, 'level must be pino numeric (30 = info)');
    assert.equal(parsed.timelockAddress, '0xdead');
  });

  it('timestamp is ISO 8601 (parseable, timezone-aware)', () => {
    capture();
    deployLog('probe');
    const parsed = JSON.parse(captured[0]) as { timestamp: string };
    assert.match(parsed.timestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(!Number.isNaN(Date.parse(parsed.timestamp)));
  });

  it('fields never override action, level or timestamp', () => {
    capture();
    deployLog('real-action', { action: 'spoofed', level: 60, timestamp: 'nope' });
    const parsed = JSON.parse(captured[0]) as Record<string, unknown>;
    assert.equal(parsed.action, 'real-action');
    assert.equal(parsed.level, 30);
    assert.notEqual(parsed.timestamp, 'nope');
  });

  it('works with no extra fields', () => {
    capture();
    deployLog('bare');
    const parsed = JSON.parse(captured[0]) as Record<string, unknown>;
    assert.deepEqual(Object.keys(parsed).sort(), ['action', 'level', 'timestamp']);
  });
});
