import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { analyzeFile } from './check-skip-todo-markers.mjs';

const PATH = 'src/example.test.ts';

describe('analyzeFile — PROHIBITED categories', () => {
  it('flags it.only as BLOCKER', () => {
    const src = `it.only('runs only this', () => {});`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].severity, 'fail');
    assert.equal(issues[0].code, 'only-permanent');
  });

  it('flags describe.only as BLOCKER', () => {
    const src = `describe.only('block', () => { it('a', () => {}); });`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'only-permanent');
  });

  it('flags test.only as BLOCKER', () => {
    const src = `test.only('only this', () => {});`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'only-permanent');
  });

  it('flags standalone describe.skip as BLOCKER (no ternary, no marker)', () => {
    const src = `describe.skip('legacy', () => { it('x', () => {}); });`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'describe-skip-standalone');
  });

  it('flags it.todo without TODO-SPEC marker', () => {
    const src = `it.todo('future feature');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'todo-missing-marker');
  });

  it('flags test.skip(true, ...) without BLOCKED-BY marker', () => {
    const src = `test.skip(true, 'temp disabled');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'skip-true-missing-marker');
  });
});

describe('analyzeFile — PERMITTED categories', () => {
  it('accepts test.skip(condition, reason) with non-literal condition', () => {
    const src = `test.skip(!foundChooser, 'random did not match');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('accepts service-gate ternary describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip', () => {
    const src = `const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('accepts it.todo when preceded by // TODO-SPEC: marker on previous line', () => {
    const src = `// TODO-SPEC: INV-Consent — constitution Property #8\nit.todo('lock contract');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('accepts it.todo when // TODO-SPEC: marker is up to 5 lines before', () => {
    const src = [
      '// TODO-SPEC: QT.H3 hasPendingTimeout API',
      '//   Contract: ...',
      '//   Required API shape: ...',
      '//',
      '//   Once implemented, write a real test.',
      'it.todo(',
      '  "QT.H3: queue-timeout exposes hasPendingTimeout(address)",',
      ');',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('accepts test.skip(true, ...) when preceded by // BLOCKED-BY: marker', () => {
    const src = [
      '// BLOCKED-BY: engram-#1099 (wagmi v2 + Next 16). Alt coverage: 04-full-duel.spec.ts',
      'test.skip(true, "blocked by upstream");',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });
});

describe('analyzeFile — edge cases', () => {
  it('ignores .only/.skip/.todo inside comments and strings', () => {
    const src = [
      `// This is about it.only — explanatory comment.`,
      `const note = 'use it.todo to lock specs';`,
      `/* describe.skip patterns are documented in AGENTS.md */`,
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('reports multiple issues at correct line numbers', () => {
    const src = [
      'it.only("a", () => {});',
      'describe("b", () => {});',
      'test.only("c", () => {});',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 2);
    assert.equal(issues[0].line, 1);
    assert.equal(issues[1].line, 3);
  });

  it('TODO-SPEC marker beyond 5-line window does NOT cover an isolated it.todo with real code in between', () => {
    const src = [
      '// TODO-SPEC: too far away',
      'const realCode = 1;',
      'function helper() {}',
      'const more = realCode;',
      'const evenMore = more;',
      'const stillMore = evenMore;',
      'it.todo("no marker in window");',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'todo-missing-marker');
  });

  it('TODO-SPEC marker above a cluster of consecutive it.todo calls covers all of them', () => {
    // This is the matchmaking-invariants pattern (PR #323 F3-G2): one marker
    // followed by 4 consecutive it.todo() calls. All four must be covered.
    const src = [
      '// TODO-SPEC: INV-Consent — constitution Property #8 (consent flow pre-impl).',
      '//            These it.todo entries are an audited spec lock.',
      'it.todo(',
      '  "queue:bot_offered is sent to player on timeout",',
      ');',
      '',
      'it.todo(',
      '  "match:found is sent only after queue:bot_accepted",',
      ');',
      '',
      'it.todo(',
      '  "queue:leave received instead of bot_accepted: player exits cleanly",',
      ');',
      '',
      'it.todo(',
      '  "silence after queue:bot_offered → grace timeout → exit cleanly",',
      ');',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0, JSON.stringify(issues));
  });

  it('returns issue.path matching the path passed in', () => {
    const src = `it.only('x', () => {});`;
    const issues = analyzeFile(src, 'apps/worker/foo.test.ts');
    assert.equal(issues[0].path, 'apps/worker/foo.test.ts');
  });

  it('accepts describe.skip used as part of a ternary even with whitespace variation', () => {
    const src = `const d = cond\n  ? describe\n  : describe.skip;`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('accepts test.skip(falsy variable, ...) — variable is non-literal', () => {
    const src = `test.skip(shouldRun, "skip if not ready");`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('does NOT flag test.skip(false, ...) — false literal is a no-op, not a permanent skip', () => {
    // Playwright semantics: test.skip(false, ...) never skips. It is dead code,
    // not a hidden test. Out of scope for this policy (a linter could catch
    // the dead code separately).
    const src = `test.skip(false, "never actually skips");`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });
});

describe('analyzeFile — unconditional skip (skip-unconditional)', () => {
  it('flags bare it.skip with a string-literal first argument', () => {
    const src = `it.skip('AT.3 — no orphaned timer after timeout', async () => {});`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].severity, 'fail');
    assert.equal(issues[0].code, 'skip-unconditional');
  });

  it('flags bare test.skip with a string-literal first argument', () => {
    const src = `test.skip('PL.2 — name', () => {});`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'skip-unconditional');
  });

  it('flags it.skip with a template-literal first argument', () => {
    const src = 'it.skip(`SO.4 — name`, () => {});';
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'skip-unconditional');
  });

  it('does NOT flag conditional test.skip with a non-literal condition', () => {
    const src = `test.skip(!ready, 'reason');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('does NOT flag test.skip(false, ...) — documented no-op, not a permanent skip', () => {
    const src = `test.skip(false, 'never actually skips');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('keeps skip-true-missing-marker for test.skip(true, ...) without colliding with skip-unconditional', () => {
    const src = `test.skip(true, 'temporarily disabled');`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'skip-true-missing-marker');
    assert.ok(!issues.some((issue) => issue.code === 'skip-unconditional'));
  });

  it('does NOT flag it.skip cited inside a line comment', () => {
    const src = `// later: it.skip('x', fn)`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('does NOT flag it.skip cited inside a string literal', () => {
    const src = `const note = 'use it.skip(...) carefully';`;
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 0);
  });

  it('reports the correct line number for an unconditional skip in a multi-line file', () => {
    const src = [
      "describe('payments', () => {",
      '  // re-enable after the refund saga lands',
      "  it.skip('AT.9 — refunds on cancel', async () => {});",
      '});',
    ].join('\n');
    const issues = analyzeFile(src, PATH);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'skip-unconditional');
    assert.equal(issues[0].line, 3);
  });
});
