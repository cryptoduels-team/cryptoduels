/**
 * Trajectory evaluation — the suppression rule (suppression_added).
 *
 * Split from trajectory-rules.test.mjs: one file, one rule. The evidence rule
 * has its own file. Together they exceed the 5,000-token budget a file must
 * stay under to be read whole.
 *
 * Run: node --test scripts/trajectory-rules.test.mjs
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findUnjustifiedSuppressions } from './trajectory-rules.mjs';

/** Build a unified diff the way `git diff --cached -U0` emits it. */
function diff(...lines) {
  return [
    'diff --git a/src/example.ts b/src/example.ts',
    'index 1111111..2222222 100644',
    '--- a/src/example.ts',
    '+++ b/src/example.ts',
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines,
  ].join('\n');
}

describe('findUnjustifiedSuppressions', () => {
  it('flags a bare @ts-expect-error', () => {
    const found = findUnjustifiedSuppressions(diff('+// @ts-expect-error'));
    assert.equal(found.length, 1);
    assert.equal(found[0].code, 'ts-directive-unjustified');
    assert.equal(found[0].path, 'src/example.ts');
  });

  it('accepts @ts-expect-error with a reason after a colon', () => {
    assert.deepEqual(
      findUnjustifiedSuppressions(diff('+// @ts-expect-error: vendor types are wrong')),
      [],
    );
  });

  it('accepts @ts-expect-error with a reason after a dash', () => {
    assert.deepEqual(
      findUnjustifiedSuppressions(diff('+// @ts-expect-error - vendor types are wrong')),
      [],
    );
  });

  it('flags a bare @ts-ignore and @ts-nocheck', () => {
    assert.equal(findUnjustifiedSuppressions(diff('+// @ts-ignore')).length, 1);
    assert.equal(findUnjustifiedSuppressions(diff('+// @ts-nocheck')).length, 1);
  });

  it('flags biome-ignore without a reason but accepts one with', () => {
    assert.equal(
      findUnjustifiedSuppressions(diff('+// biome-ignore lint/suspicious/noExplicitAny')).length,
      1,
    );
    assert.deepEqual(
      findUnjustifiedSuppressions(
        diff('+// biome-ignore lint/suspicious/noExplicitAny: boundary is unknown'),
      ),
      [],
    );
  });

  it('flags eslint-disable without a reason', () => {
    assert.equal(findUnjustifiedSuppressions(diff('+// eslint-disable-next-line')).length, 1);
    assert.deepEqual(
      findUnjustifiedSuppressions(diff('+// eslint-disable-next-line -- third-party shape')),
      [],
    );
  });

  it('ignores removed lines and context lines', () => {
    assert.deepEqual(
      findUnjustifiedSuppressions(diff('-// @ts-expect-error', ' // @ts-ignore')),
      [],
    );
  });

  it('ignores a clean added line', () => {
    assert.deepEqual(findUnjustifiedSuppressions(diff('+const a = 1;')), []);
  });

  it('reports the line number inside the new file', () => {
    const found = findUnjustifiedSuppressions(diff('+const a = 1;', '+// @ts-ignore'));
    assert.equal(found.length, 1);
    assert.equal(found[0].line, 2);
  });
});

describe('findUnjustifiedSuppressions — hunk boundaries', () => {
  it('does not mistake hunk content starting with "+++ " for a file header', () => {
    const found = findUnjustifiedSuppressions(
      [
        'diff --git a/y.ts b/y.ts',
        '--- a/y.ts',
        '+++ b/y.ts',
        '@@ -0,0 +1,2 @@',
        '+++ foo',
        '+// @ts-ignore',
      ].join('\n'),
    );
    assert.equal(found.length, 1);
    assert.equal(found[0].path, 'y.ts');
    assert.equal(found[0].line, 2);
  });

  it('handles a deleted file (+++ /dev/null) without a false positive', () => {
    const found = findUnjustifiedSuppressions(
      [
        'diff --git a/gone.ts b/gone.ts',
        'deleted file mode 100644',
        '--- a/gone.ts',
        '+++ /dev/null',
        '@@ -1 +0,0 @@',
        '-// @ts-ignore',
      ].join('\n'),
    );
    assert.deepEqual(found, []);
  });

  it('tracks the new path across a rename', () => {
    const found = findUnjustifiedSuppressions(
      [
        'diff --git a/old.ts b/new.ts',
        'similarity index 90%',
        'rename from old.ts',
        'rename to new.ts',
        '--- a/old.ts',
        '+++ b/new.ts',
        '@@ -1,0 +2 @@',
        '+// @ts-expect-error',
      ].join('\n'),
    );
    assert.equal(found.length, 1);
    assert.equal(found[0].path, 'new.ts');
    assert.equal(found[0].line, 2);
  });

  it('counts lines correctly across two hunks in one file', () => {
    const found = findUnjustifiedSuppressions(
      [
        'diff --git a/z.ts b/z.ts',
        '--- a/z.ts',
        '+++ b/z.ts',
        '@@ -1,0 +2 @@',
        '+const a = 1;',
        '@@ -10,0 +20 @@',
        '+// @ts-ignore',
      ].join('\n'),
    );
    assert.equal(found.length, 1);
    assert.equal(found[0].line, 20);
  });
});

describe('findUnjustifiedSuppressions — directive must be a comment, not text', () => {
  const one = (...added) =>
    [
      'diff --git a/x.ts b/x.ts',
      '--- a/x.ts',
      '+++ b/x.ts',
      `@@ -0,0 +1,${added.length} @@`,
      ...added,
    ].join('\n');

  it('does not flag a string literal that mentions the directive', () => {
    assert.deepEqual(
      findUnjustifiedSuppressions(one('+const msg = "use @ts-ignore if needed";')),
      [],
    );
  });

  it('does not flag markdown prose that documents the directive', () => {
    const md = [
      'diff --git a/doc.md b/doc.md',
      '--- a/doc.md',
      '+++ b/doc.md',
      '@@ -0,0 +1,1 @@',
      '+- // @ts-ignore silences the next line',
    ].join('\n');
    assert.deepEqual(findUnjustifiedSuppressions(md), []);
  });

  it('still flags a real block comment', () => {
    assert.equal(findUnjustifiedSuppressions(one('+/* @ts-ignore */')).length, 1);
  });

  it('still flags a real line comment with leading indentation', () => {
    assert.equal(findUnjustifiedSuppressions(one('+    // @ts-ignore')).length, 1);
  });
});

describe('findUnjustifiedSuppressions — a directive mentioned mid-sentence is prose', () => {
  const one = (...added) =>
    [
      'diff --git a/x.mjs b/x.mjs',
      '--- a/x.mjs',
      '+++ b/x.mjs',
      `@@ -0,0 +1,${added.length} @@`,
      ...added,
    ].join('\n');

  it('does not flag a JSDoc line that mentions the directive mid-sentence', () => {
    // Measured on this repo's own trajectory-rules.mjs: three false positives.
    assert.deepEqual(
      findUnjustifiedSuppressions(one('+ * stated reason (the three @ts- families, biome-ignore')),
      [],
    );
  });

  it('does not flag prose that names a directive inside a sentence', () => {
    assert.deepEqual(
      findUnjustifiedSuppressions(one('+ * and eslint-disable). `clean-code` forbids them')),
      [],
    );
  });

  it('still flags a directive that opens the comment', () => {
    assert.equal(findUnjustifiedSuppressions(one('+// @ts-ignore')).length, 1);
    assert.equal(findUnjustifiedSuppressions(one('+/* @ts-ignore */')).length, 1);
    assert.equal(findUnjustifiedSuppressions(one('+// biome-ignore lint/a/b')).length, 1);
  });
});
