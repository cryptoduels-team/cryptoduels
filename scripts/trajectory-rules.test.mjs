/**
 * Trajectory evaluation rules — the deterministic half.
 *
 * Run: node --test scripts/trajectory-rules.test.mjs
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findUnjustifiedSuppressions, findUnverifiedClaims } from './trajectory-rules.mjs';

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

/** Build a session JSONL line for an assistant message. */
function msg(...parts) {
  return JSON.stringify({ type: 'message', message: { role: 'assistant', content: parts } });
}

const text = (t) => ({ type: 'text', text: t });
const bash = (command) => ({
  type: 'toolCall',
  id: `call_${command.length}`,
  name: 'bash',
  arguments: { command },
});

/** The toolResult that closes a `bash(command)` call. */
const bashResult = (command, isError = false) =>
  JSON.stringify({
    type: 'message',
    message: {
      role: 'toolResult',
      toolCallId: `call_${command.length}`,
      toolName: 'bash',
      isError,
      content: [],
    },
  });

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

describe('findUnverifiedClaims', () => {
  it('flags a green claim with no verification command before it', () => {
    const session = [msg(text('Los tests pasan en verde.')), msg(bash('git status'))].join('\n');
    const found = findUnverifiedClaims(session);
    assert.equal(found.length, 1);
    assert.equal(found[0].code, 'claim-without-evidence');
  });

  it('accepts a claim made after a verification command ran', () => {
    const session = [
      msg(bash('pnpm test:run')),
      bashResult('pnpm test:run'),
      msg(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('flags a claim made before the command that would back it', () => {
    const session = [msg(text('Todos los checks en verde.')), msg(bash('pnpm type-check'))].join(
      '\n',
    );
    assert.equal(findUnverifiedClaims(session).length, 1);
  });

  it('does not flag a session with no claim at all', () => {
    assert.deepEqual(
      findUnverifiedClaims(
        [msg(text('Implementado el lector.')), msg(bash('pnpm lint'))].join('\n'),
      ),
      [],
    );
  });

  it('does not treat a read-only command as verification', () => {
    const session = [msg(bash('git diff --stat')), msg(text('tests pass'))].join('\n');
    assert.equal(findUnverifiedClaims(session).length, 1);
  });

  it('accepts the Spanish green claim after ci:local', () => {
    const session = [
      msg(bash('pnpm ci:local')),
      bashResult('pnpm ci:local'),
      msg(text('Todo en verde.')),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session), []);
  });
});

describe('findUnverifiedClaims — false-positive guards', () => {
  it('ignores text in a toolResult (memory/tool output is not an agent claim)', () => {
    const session = JSON.stringify({
      type: 'message',
      message: {
        role: 'toolResult',
        content: [{ type: 'text', text: 'Checks en verde.' }],
      },
    });
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('ignores text in a user message', () => {
    const session = JSON.stringify({
      type: 'message',
      message: { role: 'user', content: [{ type: 'text', text: 'los tests pasan en verde' }] },
    });
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('does not treat a negated outcome as a green claim', () => {
    const session = msg(text('Los tests no pasan.')).concat(
      '\n',
      msg(text('El lint sigue en rojo.')),
    );
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('does not flag a claim used as a contrast inside a sentence', () => {
    const session = msg(
      text('Verificamos el resultado —tests, gates, 20 checks en verde— pero nunca el camino.'),
    );
    assert.deepEqual(findUnverifiedClaims(session), []);
  });
});

describe('findUnverifiedClaims — verification must succeed, not merely run', () => {
  /** A bash toolCall with an explicit id. */
  const call = (id, command) => ({
    type: 'toolCall',
    id,
    name: 'bash',
    arguments: { command },
  });

  /** The tool result that answers a given call id. */
  const result = (id, isError) =>
    JSON.stringify({
      type: 'message',
      message: { role: 'toolResult', toolCallId: id, toolName: 'bash', isError, content: [] },
    });

  const assistant = (...parts) =>
    JSON.stringify({ type: 'message', message: { role: 'assistant', content: parts } });

  it('flags a green claim after a verification command that FAILED', () => {
    const session = [
      assistant(call('c1', 'pnpm test:run')),
      result('c1', true),
      assistant(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session).length, 1);
  });

  it('accepts a green claim after a verification command that PASSED', () => {
    const session = [
      assistant(call('c1', 'pnpm test:run')),
      result('c1', false),
      assistant(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('does not count a non-verification command that passed', () => {
    const session = [
      assistant(call('c1', 'git status')),
      result('c1', false),
      assistant(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session).length, 1);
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

describe('findUnverifiedClaims — correlation is order-independent', () => {
  const assistant = (...parts) =>
    JSON.stringify({ type: 'message', message: { role: 'assistant', content: parts } });
  const call = (id, command) => ({ type: 'toolCall', id, name: 'bash', arguments: { command } });
  const result = (id, isError) =>
    JSON.stringify({
      type: 'message',
      message: { role: 'toolResult', toolCallId: id, toolName: 'bash', isError, content: [] },
    });

  it('accepts a claim when the result is written before its call', () => {
    const session = [
      result('c1', false),
      assistant(call('c1', 'pnpm test')),
      assistant(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session), []);
  });

  it('flags a claim when the verification result is missing entirely', () => {
    const session = [
      assistant(call('c1', 'pnpm test')),
      assistant(text('Los tests pasan en verde.')),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session).length, 1);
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

describe('findUnverifiedClaims — blocking must be commit-proximate, not session-wide', () => {
  const A = (...c) =>
    JSON.stringify({ type: 'message', message: { role: 'assistant', content: c } });
  const T = (t) => A({ type: 'text', text: t });

  /** A session whose claim sits far back, followed by lots of clean work. */
  const staleClaimSession = () => {
    const lines = [T('Los tests pasan en verde.')];
    for (let i = 0; i < 60; i++) {
      lines.push(
        A({ type: 'toolCall', id: `c${i}`, name: 'bash', arguments: { command: `ls dir${i}` } }),
      );
    }
    return lines.join('\n');
  };

  it('reports a stale claim when scanning the whole session (advisory mode)', () => {
    assert.equal(findUnverifiedClaims(staleClaimSession()).length, 1);
  });

  it('does not block on a claim made long before the commit', () => {
    // Session-wide scope is right for measurement; for BLOCKING it would reject
    // every commit for the rest of the session because of one old slip.
    assert.deepEqual(findUnverifiedClaims(staleClaimSession(), { tailMessages: 20 }), []);
  });

  it('blocks on a claim made in the messages right before the commit', () => {
    const session = [
      A({ type: 'toolCall', id: 'c1', name: 'bash', arguments: { command: 'ls' } }),
      A({ type: 'toolCall', id: 'c2', name: 'bash', arguments: { command: 'ls' } }),
      T('Todo en verde, listo para commitear.'),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });

  it('still accepts a claim in the tail when verification passed in the tail', () => {
    const session = [
      A({ type: 'toolCall', id: 'c1', name: 'bash', arguments: { command: 'pnpm test' } }),
      JSON.stringify({
        type: 'message',
        message: {
          role: 'toolResult',
          toolCallId: 'c1',
          toolName: 'bash',
          isError: false,
          content: [],
        },
      }),
      T('Todo en verde.'),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session, { tailMessages: 20 }), []);
  });
});

describe('findUnverifiedClaims — a background job result is evidence too', () => {
  const A = (...c) =>
    JSON.stringify({ type: 'message', message: { role: 'assistant', content: c } });
  const T = (t) => A({ type: 'text', text: t });
  /** The shape pi writes when a background job finishes. */
  const notice = (code, command) =>
    JSON.stringify({
      type: 'custom_message',
      customType: 'gentle-jobs.notice',
      content: `Background job job-7 ("x") exited with code ${code} after 12s.\nCommand: ${command}\nLast output:\n test files passed`,
    });

  it('accepts a passed background verification as evidence', () => {
    // Measured: this session was blocked by its own gate after running tests
    // through bash_background, whose result arrives as a job notice, not as a
    // toolResult. The verification happened; the gate could not see it.
    const session = [
      A({
        type: 'toolCall',
        id: 'bg1',
        name: 'bash_background',
        arguments: { command: 'pnpm --filter worker test:run' },
      }),
      notice(0, 'pnpm --filter worker test:run'),
      T('Los tests pasan: 2931 passed.'),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session, { tailMessages: 20 }), []);
  });

  /** Build a session: background call, one notice, one claim. */
  const sessionWith = (code, command) =>
    [
      A({ type: 'toolCall', id: 'bg', name: 'bash_background', arguments: { command } }),
      notice(code, command),
      T('Los tests pasan.'),
    ].join('\n');

  // The pair assertions below are what make these load-bearing. Asserting only
  // "a failed notice is flagged" proves nothing: unverified is the default, so
  // the test would pass with the notice branch deleted entirely. Verified by
  // mutation — only the accepted case failed when the branch was removed.
  it('accepts exit code 0 and rejects a non-zero exit, for the same command', () => {
    assert.deepEqual(
      findUnverifiedClaims(sessionWith(0, 'pnpm --filter worker test:run'), { tailMessages: 20 }),
      [],
    );
    assert.equal(
      findUnverifiedClaims(sessionWith(1, 'pnpm --filter worker test:run'), { tailMessages: 20 })
        .length,
      1,
    );
  });

  it('accepts a verification command and rejects a non-verification one, at exit 0', () => {
    assert.deepEqual(
      findUnverifiedClaims(sessionWith(0, 'pnpm --filter worker test:run'), { tailMessages: 20 }),
      [],
    );
    assert.equal(
      findUnverifiedClaims(sessionWith(0, 'pnpm build'), { tailMessages: 20 }).length,
      1,
    );
  });

  it('treats an unparseable exit code as unverified', () => {
    const noCode = JSON.stringify({
      type: 'custom_message',
      customType: 'gentle-jobs.notice',
      content: 'Background job job-7 ("x") terminated.\nCommand: pnpm test',
    });
    const session = [
      A({
        type: 'toolCall',
        id: 'bg',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
      noCode,
      T('Los tests pasan.'),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });
});
