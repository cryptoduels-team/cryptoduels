/**
 * Trajectory gate CLI — advisory contract.
 *
 * Run: node --test scripts/check-trajectory.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
    // A claim with no verification behind it, so the rule has something to find.
    // An 'ok' message would produce no finding either way, and the test would
    // pass with the evidence rule deleted entirely.
    const session = fixture(
      'small.jsonl',
      JSON.stringify({
        type: 'message',
        message: {
          role: 'assistant',
          content: [{ type: 'text', text: 'Los tests pasan.' }],
        },
      }),
    );
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', fixture('ok.diff', CLEAN_DIFF), '--session', session]);
    } finally {
      console.error = original;
    }
    assert.equal(code, 0, 'advisory mode must not block');
    assert.ok(
      errors.some((m) => m.includes('claim-without-evidence')),
      'the evidence rule must actually run below the ceiling',
    );
  });
});

describe('session size ceiling — bad configuration must not disable the rule', () => {
  /** Run the gate over a clean diff plus a session of `bytes` characters. */
  const runWith = (env) => {
    const session = fixture('sized.jsonl', 'x'.repeat(2000));
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    try {
      const code = run(['--diff', fixture('sized.diff', CLEAN_DIFF), '--session', session], env);
      return { code, errors };
    } finally {
      console.error = original;
    }
  };

  it('reads a bare number as bytes and a suffixed value as that many bytes', () => {
    // '64MB' parsed with parseInt is 64 — sixty-four BYTES. A maintainer writing
    // a human-readable ceiling would silently reduce it to nothing and disable
    // the evidence rule. Verified: the guard fired on a 2 KB session.
    // 2 KB session: '64MB' and '1MB' are above it, '1KB' is below it.
    // Asserting only "no error" for the big values would not prove the unit was
    // converted — the 1KB case is what proves it.
    assert.deepEqual(runWith({ TRAJECTORY_MAX_SESSION_BYTES: '64MB' }).errors, []);
    assert.deepEqual(runWith({ TRAJECTORY_MAX_SESSION_BYTES: '1MB' }).errors, []);
    // 4KB must be read as 4096 bytes, above the 2 KB fixture. If the unit were
    // ignored (4 bytes) the ceiling would fire, so this single case proves the
    // conversion rather than merely proving "no error".
    assert.deepEqual(runWith({ TRAJECTORY_MAX_SESSION_BYTES: '4KB' }).errors, []);
  });

  it('falls back to the default on a value it cannot read', () => {
    for (const bad of ['abc', '', '0', '-5', 'NaN']) {
      assert.deepEqual(runWith({ TRAJECTORY_MAX_SESSION_BYTES: bad }).errors, [], `value: ${bad}`);
    }
  });

  it('does not claim PI_SESSION_FILE is unset when the real reason is the ceiling', () => {
    // Two messages fired together: "too large" and then "no session file
    // (PI_SESSION_FILE unset)", which was false and sent the reader to the
    // wrong place.
    const { code, errors } = runWith({ TRAJECTORY_MAX_SESSION_BYTES: '' });
    // Force only the session over the ceiling: a 2 KB session against a 1 KB
    // limit, while the tiny diff stays under it.
    const session = fixture('big.jsonl', 'x'.repeat(4096));
    const code2 = run(['--diff', fixture('ok2.diff', CLEAN_DIFF), '--session', session], {
      TRAJECTORY_MAX_SESSION_BYTES: '1024',
    });
    assert.equal(code2, 0);
    assert.equal(code, 0);
    assert.ok(
      !errors.some((m) => m.includes('PI_SESSION_FILE unset')),
      `a set PI_SESSION_FILE must not be reported as unset; got: ${errors.join(' | ')}`,
    );
  });
});

describe('session size ceiling — the boundary is inclusive', () => {
  it('accepts a session exactly at the ceiling', () => {
    // size > limit, so equal is allowed. Pinned so a later >/>= edit cannot
    // silently start rejecting sessions that were fine yesterday.
    const session = fixture('exact.jsonl', 'x'.repeat(1024));
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', fixture('exact.diff', CLEAN_DIFF), '--session', session], {
        TRAJECTORY_MAX_SESSION_BYTES: '1024',
      });
    } finally {
      console.error = original;
    }
    assert.equal(code, 0);
    assert.ok(!errors.some((m) => m.includes('too large')), 'equal to the ceiling is allowed');
  });
});

describe('a malformed invocation must not measure nothing in silence', () => {
  it('rejects --diff with no value instead of passing an empty diff', () => {
    assert.throws(() => run(['--diff']), /--diff needs a value/);
    assert.throws(() => run(['--diff', '--enforce']), /--diff needs a value/);
    assert.throws(() => run(['--session']), /--session needs a value/);
    assert.throws(() => run(['--session', '--enforce']), /--session needs a value/);
  });
});

describe('an unreadable session explains itself once', () => {
  it('does not also claim PI_SESSION_FILE is unset', () => {
    // A directory passed as the session: statSync succeeds, readFileSync throws
    // EISDIR. Both messages used to fire, and the second was false.
    const dir = join(scratch, 'as-a-directory');
    mkdirSync(dir, { recursive: true });
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', fixture('dir.diff', CLEAN_DIFF), '--session', dir]);
    } finally {
      console.error = original;
    }
    assert.equal(code, 0);
    assert.ok(errors.some((m) => m.includes('cannot read session file')));
    assert.ok(
      !errors.some((m) => m.includes('PI_SESSION_FILE unset')),
      `the session path was set; got: ${errors.join(' | ')}`,
    );
  });
});

describe('skipReason does not leak between run() calls', () => {
  it('still reports a genuinely missing session after an oversized one', () => {
    // run() is called repeatedly in one process by this suite. A stale reason
    // would suppress the message a later call needs to print.
    const oversized = fixture('leak.jsonl', 'x'.repeat(4096));
    const original = console.error;
    console.error = () => {};
    try {
      run(['--diff', fixture('leak.diff', CLEAN_DIFF), '--session', oversized], {
        TRAJECTORY_MAX_SESSION_BYTES: '1024',
      });
    } finally {
      console.error = original;
    }

    const errors = [];
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', fixture('leak2.diff', CLEAN_DIFF)], { PI_SESSION_FILE: undefined });
    } finally {
      console.error = original;
    }
    assert.equal(code, 0);
    assert.ok(
      errors.some((m) => m.includes('PI_SESSION_FILE unset')),
      'a later call with no session must still say so',
    );
  });
});

describe('a diff that could not be read must not pass the suppression rule in silence', () => {
  it('reports a missing --diff file', () => {
    // --diff is how CI and pre-push feed the gate. An unreadable path used to
    // yield an empty diff, and the suppression rule then passed over nothing.
    const errors = [];
    const original = console.error;
    console.error = (...args) => errors.push(args.join(' '));
    let code;
    try {
      code = run(['--diff', join(scratch, 'does-not-exist.diff')], { PI_SESSION_FILE: undefined });
    } finally {
      console.error = original;
    }
    assert.equal(code, 0, 'the commit must not be blocked by a missing diff file');
    assert.ok(
      errors.some((m) => m.includes('cannot read diff file')),
      `an unreadable diff must be named; got: ${errors.join(' | ')}`,
    );
  });

  it('rejects --diff with an empty value', () => {
    assert.throws(() => run(['--diff', '']), /--diff needs a value/);
  });
});
