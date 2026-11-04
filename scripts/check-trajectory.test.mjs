/**
 * Trajectory gate CLI — advisory contract.
 *
 * Run: node --test scripts/check-trajectory.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { run } from './check-trajectory.mjs';

/** One scratch dir per test run, removed when the suite ends. */
const scratch = mkdtempSync(join(tmpdir(), 'trajectory-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;

/** Write a fixture file into the scratch dir and return its path. */
function fixture(name, content) {
  const path = join(scratch, `${counter++}-${name}`);
  writeFileSync(path, content, 'utf8');
  return path;
}

const CLEAN_DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -0,0 +1,1 @@',
  '+const a = 1;',
].join('\n');

const DIRTY_DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -0,0 +1,1 @@',
  '+// @ts-ignore',
].join('\n');

const CLEAN_SESSION = JSON.stringify({
  type: 'message',
  message: { content: [{ type: 'toolCall', name: 'bash', arguments: { command: 'pnpm test' } }] },
});

describe('run', () => {
  it('exits 0 on a clean diff and clean session', () => {
    const diffPath = fixture('clean.diff', CLEAN_DIFF);
    const sessionPath = fixture('clean.jsonl', CLEAN_SESSION);
    assert.equal(run(['--diff', diffPath, '--session', sessionPath], {}), 0);
  });

  it('exits 0 on findings when advisory (the default)', () => {
    const diffPath = fixture('dirty.diff', DIRTY_DIFF);
    const sessionPath = fixture('clean.jsonl', CLEAN_SESSION);
    assert.equal(run(['--diff', diffPath, '--session', sessionPath], {}), 0);
  });

  it('exits 1 on findings under --enforce', () => {
    const diffPath = fixture('dirty.diff', DIRTY_DIFF);
    const sessionPath = fixture('clean.jsonl', CLEAN_SESSION);
    assert.equal(run(['--diff', diffPath, '--session', sessionPath, '--enforce'], {}), 1);
  });

  it('exits 0 under --enforce when there is nothing to report', () => {
    const diffPath = fixture('clean.diff', CLEAN_DIFF);
    const sessionPath = fixture('clean.jsonl', CLEAN_SESSION);
    assert.equal(run(['--diff', diffPath, '--session', sessionPath, '--enforce'], {}), 0);
  });

  it('skips the session rule when no session is available', () => {
    const diffPath = fixture('clean.diff', CLEAN_DIFF);
    assert.equal(run(['--diff', diffPath], {}), 0);
  });

  it('does not fail on a missing session file', () => {
    const diffPath = fixture('clean.diff', CLEAN_DIFF);
    assert.equal(run(['--diff', diffPath, '--session', '/nonexistent/session.jsonl'], {}), 0);
  });
});
