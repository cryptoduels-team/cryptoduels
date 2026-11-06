/**
 * Trajectory evaluation — the evidence rule (evidence_before_claim).
 *
 * Split from trajectory-rules.test.mjs: one file, one rule. The suppression
 * rule has its own file. Together they exceed the 5,000-token budget a file
 * must stay under to be read whole.
 *
 * Run: node --test scripts/trajectory-evidence.test.mjs
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findUnverifiedClaims } from './trajectory-rules.mjs';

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

/** The toolResult that closes a bash(command) call. */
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

  /** The accepted case, asserted in both paired tests below. */
  const accepted = () =>
    findUnverifiedClaims(sessionWith(0, 'pnpm --filter worker test:run'), { tailMessages: 20 });

  it('accepts exit code 0 and rejects a non-zero exit, for the same command', () => {
    assert.deepEqual(accepted(), []);
    assert.equal(
      findUnverifiedClaims(sessionWith(1, 'pnpm --filter worker test:run'), { tailMessages: 20 })
        .length,
      1,
    );
  });

  it('accepts a verification command and rejects a non-verification one, at exit 0', () => {
    assert.deepEqual(accepted(), []);
    assert.equal(
      findUnverifiedClaims(sessionWith(0, 'pnpm build'), { tailMessages: 20 }).length,
      1,
    );
  });

  it('accepts a notice that arrives before its tool call', () => {
    // Notices and calls are independent lines; the scan is order-independent
    // because "verified" is sticky once set. Pinned so a refactor that starts
    // correlating notice-to-call by adjacency cannot break it silently.
    const session = [
      notice(0, 'pnpm test'),
      A({
        type: 'toolCall',
        id: 'bg',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
      T('Los tests pasan.'),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session, { tailMessages: 20 }), []);
  });

  it('lets the first passing notice win over a later failing one', () => {
    // Documented intent: evidence is evidence. A green run earlier in the
    // session still backs the claim; the gate is not re-litigating it.
    const session = [
      A({
        type: 'toolCall',
        id: 'bg1',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
      notice(0, 'pnpm test'),
      A({
        type: 'toolCall',
        id: 'bg2',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
      notice(1, 'pnpm test'),
      T('Los tests pasan.'),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session, { tailMessages: 20 }), []);
  });

  it('accepts a notice whose call sits outside the tail window', () => {
    // Measured on this repo's corpus: 2 of 28 call→notice pairs are more than
    // 20 lines apart, up to 48. The tail window limits which CLAIMS we judge,
    // not how far back the evidence for them may sit — a background job reports
    // asynchronously, so its call can legitimately fall outside the window while
    // the notice is inside it.
    const lines = [
      A({
        type: 'toolCall',
        id: 'bg',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
    ];
    for (let i = 0; i < 25; i++) {
      lines.push(A({ type: 'text', text: 'waiting for the suite' }));
    }
    lines.push(notice(0, 'pnpm test'), T('Los tests pasan.'));

    assert.deepEqual(findUnverifiedClaims(lines.join('\n'), { tailMessages: 20 }), []);
  });

  it('does not accept a notice that no background call in the session backs', () => {
    // Both judges found this independently. The toolResult path requires a
    // correlated toolCall; the notice path required nothing, so a notice line
    // with no matching bash_background call granted evidence on its own.
    // Correlation is by command, because that is what the notice carries.
    const orphan = JSON.stringify({
      type: 'custom_message',
      customType: 'gentle-jobs.notice',
      content: 'Background job job-1 ("x") exited with code 0 after 5s.\nCommand: pnpm test\n',
    });
    const session = [orphan, T('Los tests pasan.')].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });

  it('does not accept a notice whose command differs from the background call', () => {
    const session = [
      A({
        type: 'toolCall',
        id: 'bg',
        name: 'bash_background',
        arguments: { command: 'pnpm build' },
      }),
      notice(0, 'pnpm test'),
      T('Los tests pasan.'),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });

  // Both cases below are paired with an accepted case on purpose. Asserting
  // only "this notice does not count" proves nothing: unverified is the
  // default, so it would pass with the notice branch deleted. The accepted
  // line is what makes the rejection mean something.
  it('treats an empty command in a notice as no evidence', () => {
    const emptyCmd = JSON.stringify({
      type: 'custom_message',
      customType: 'gentle-jobs.notice',
      content: 'Background job job-7 ("x") exited with code 0 after 12s.\nCommand: \n',
    });
    const session = [
      A({
        type: 'toolCall',
        id: 'bg',
        name: 'bash_background',
        arguments: { command: 'pnpm test' },
      }),
      emptyCmd,
      T('Los tests pasan.'),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
    assert.deepEqual(accepted(), []);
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
    assert.deepEqual(accepted(), []);
  });
});

describe('findUnverifiedClaims — what counts as verification', () => {
  const CLAIM = 'All checks are green.';

  it('accepts a remote CI status read, which carries a real exit code', () => {
    // An agent that says "CI is green" after actually reading the checks was
    // accused of claiming without evidence, because only local test runs were
    // recognised. `gh pr checks` exits non-zero when a check failed, so it is
    // evidence in the same sense a test run is.
    const session = [
      msg(bash('gh pr checks 1622')),
      bashResult('gh pr checks 1622'),
      msg(text(CLAIM)),
    ].join('\n');
    assert.deepEqual(findUnverifiedClaims(session, { tailMessages: 20 }), []);
  });

  it('still rejects a data dump that asserts nothing', () => {
    // `gh pr view --json ...` prints the same data whether the checks passed or
    // failed and always exits 0. Recognising it would turn the gate into a
    // rubber stamp: the presence of a command would imply a verdict it never
    // reached.
    const session = [
      msg(bash('gh pr view 1622 --json statusCheckRollup')),
      bashResult('gh pr view 1622 --json statusCheckRollup'),
      msg(text(CLAIM)),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });

  it('does not accept a CI read that itself failed', () => {
    // Two judges read `gh pr checks` as "presence-only" and said a failed run
    // would still whitelist the claim. It does not: the matcher only decides
    // WHERE to look, and the generic correlation rejects a matched command
    // whose toolResult reports an error. This test pins that, because the
    // mechanism is easy to misread from the regex alone.
    const session = [
      msg(bash('gh pr checks 1622')),
      bashResult('gh pr checks 1622', true),
      msg(text(CLAIM)),
    ].join('\n');
    assert.equal(findUnverifiedClaims(session, { tailMessages: 20 }).length, 1);
  });
});
