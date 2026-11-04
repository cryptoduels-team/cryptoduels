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

describe('session size ceiling', () => {
  it('skips the evidence rule, loudly, on a session too large to load', () => {
    // The gate reads the session with readFileSync: the whole file lands in
    // memory on every commit. Real sessions here top out at 6.8 MB and parsing
    // one costs ~15 ms, so the ceiling is not about speed — it is about never
    // hanging a commit on a runaway file. Degrading with a message beats
    // loading a gigabyte to judge a heuristic.
    const huge = fixture('huge.jsonl', 'xxxx');
    // Declare a ceiling below the file's size rather than writing gigabytes.
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', fixture('clean.diff', CLEAN_DIFF), '--session', huge], {
        PI_SESSION_FILE: huge,
        TRAJECTORY_MAX_SESSION_BYTES: '1',
      });
    } finally {
      console.error = original;
    }

    assert.equal(code, 0, 'an oversized session must not block the commit');
    assert.ok(
      errors.some((m) => m.includes('too large')),
      'skipping silently would hide the reason the rule did not run',
    );
  });
});

describe('session size ceiling — the normal path is untouched', () => {
  it('still evaluates a session below the ceiling', () => {
    const session = fixture(
      'small.jsonl',
      JSON.stringify({
        type: 'message',
        message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] },
      }),
    );
    assert.equal(run(['--diff', fixture('ok.diff', CLEAN_DIFF), '--session', session]), 0);
  });
});
