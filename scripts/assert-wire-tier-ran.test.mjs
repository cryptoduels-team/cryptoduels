/**
 * Tests for scripts/assert-wire-tier-ran.mjs.
 *
 * The script exists to stop a green CI run that executed nothing, so the cases
 * that matter are the dishonest ones: a fully skipped suite, an empty report, and
 * a report whose counters disagree with its per-test results (which is what a
 * reporter change looks like).
 *
 * Run: node --test scripts/assert-wire-tier-ran.test.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { summarize, verdict } from './assert-wire-tier-ran.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assert-wire-tier-ran.mjs');

const file = (assertionResults, counters = {}) => ({
  ...counters,
  testResults: [{ assertionResults }],
});

describe('summarize', () => {
  it('prefers the aggregate counters when present', () => {
    const report = file([{ status: 'passed' }], {
      numPassedTests: 7,
      numFailedTests: 0,
      numPendingTests: 0,
      numTotalTests: 7,
    });
    assert.deepEqual(summarize(report), { passed: 7, failed: 0, skipped: 0, total: 7 });
  });

  it('falls back to per-test statuses when a reporter drops the counters', () => {
    const report = file([{ status: 'passed' }, { status: 'failed' }, { status: 'pending' }]);
    assert.deepEqual(summarize(report), { passed: 1, failed: 1, skipped: 1, total: 3 });
  });

  it('treats a report with no testResults as empty', () => {
    assert.deepEqual(summarize({}), { passed: 0, failed: 0, skipped: 0, total: 0 });
  });
});

describe('verdict', () => {
  it('accepts a suite that ran to completion', () => {
    assert.equal(verdict({ passed: 12, failed: 0, skipped: 0, total: 12 }).ok, true);
  });

  it('rejects a fully skipped suite, which is the false green this exists for', () => {
    const result = verdict({ passed: 0, failed: 0, skipped: 12, total: 12 });
    assert.equal(result.ok, false);
    assert.match(result.reason, /skipped/);
  });

  it('rejects a partially skipped suite: one skipped wire test is an unrun wire test', () => {
    assert.equal(verdict({ passed: 11, failed: 0, skipped: 1, total: 12 }).ok, false);
  });

  it('rejects an empty report', () => {
    assert.equal(verdict({ passed: 0, failed: 0, skipped: 0, total: 0 }).ok, false);
  });

  it('rejects a report with failures even when others passed', () => {
    assert.equal(verdict({ passed: 11, failed: 1, skipped: 0, total: 12 }).ok, false);
  });
});

describe('CLI', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wire-guard-'));
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const run = (report) => {
    const file = path.join(dir, 'report.json');
    if (report !== undefined) fs.writeFileSync(file, JSON.stringify(report));
    try {
      return { code: 0, out: execFileSync(process.execPath, [SCRIPT, file], { encoding: 'utf8' }) };
    } catch (err) {
      return { code: err.status ?? 1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
    }
  };

  it('exits 0 and prints the counts when the tier ran', () => {
    const { code, out } = run(file([{ status: 'passed' }, { status: 'passed' }]));
    assert.equal(code, 0);
    assert.match(out, /2 passed, 0 failed, 0 skipped/);
  });

  it('exits 1 when everything was skipped', () => {
    const { code, out } = run(file([{ status: 'pending' }]));
    assert.equal(code, 1);
    assert.match(out, /skipped/);
  });

  it('exits 2 when the report cannot be read', () => {
    fs.rmSync(path.join(dir, 'report.json'), { force: true });
    assert.equal(run(undefined).code, 2);
  });
});
