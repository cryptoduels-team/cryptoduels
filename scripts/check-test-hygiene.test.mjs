/**
 * Tests for scripts/check-test-hygiene.mjs — the ratchet that keeps the testing
 * standard from decaying (docs/testing/TESTING-GUIDELINES.md §9).
 *
 * The gate is only worth having if its verdicts are reproducible, so every rule
 * is pinned here with the two cases that matter: the violation it must catch and
 * the legitimate code it must NOT flag. A false positive trains people to ignore
 * the gate, which is worse than no gate.
 *
 * Run: node --test scripts/check-test-hygiene.test.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  analyzeSource,
  classifyMock,
  diffBaseline,
  findMockCalls,
  findTestBlocks,
  sanitize,
  toBaseline,
} from './check-test-hygiene.mjs';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-test-hygiene.mjs');

describe('classifyMock', () => {
  it('flags mocks of our own source', () => {
    for (const id of ['@/matchmaking/bot.js', './helpers.js']) {
      assert.equal(classifyMock(id)?.category, 'own-source', id);
    }
  });

  it('flags storage, chain and logger mocks by category', () => {
    assert.equal(classifyMock('ioredis')?.category, 'storage');
    assert.equal(classifyMock('redis')?.category, 'storage');
    assert.equal(classifyMock('viem')?.category, 'chain');
    assert.equal(classifyMock('viem/siwe')?.category, 'chain');
    assert.equal(classifyMock('wagmi')?.category, 'chain');
    assert.equal(classifyMock('../logger.js')?.category, 'logger');
    assert.equal(classifyMock('../infra/wide-logger.js')?.category, 'logger');
  });

  it('allows third-party modules that are not state we own', () => {
    for (const id of ['gsap', 'next/navigation', '@tanstack/react-query', 'node:fs']) {
      assert.equal(classifyMock(id), null, id);
    }
  });

  it('does not classify a package whose name merely contains a forbidden one', () => {
    assert.equal(classifyMock('@scope/redis-utils'), null);
    assert.equal(classifyMock('viem-fork-helper'), null);
  });
});

describe('sanitize', () => {
  it('blanks comments and string literals but preserves offsets and newlines', () => {
    const src = "const a = 'vi.mock(\"ioredis\")'; // vi.mock('redis')\n/* vi.mock('viem') */\n";
    const clean = sanitize(src);
    assert.equal(clean.length, src.length);
    assert.equal(clean.split('\n').length, src.split('\n').length);
    assert.equal(clean.includes('ioredis'), false);
    assert.equal(clean.includes('redis'), false);
  });
});

describe('findMockCalls', () => {
  it('finds real calls with their line numbers and ids', () => {
    const src = [
      "import x from 'y';",
      "vi.mock('ioredis', () => ({}));",
      "jest.mock('../logger.js');",
    ].join('\n');
    assert.deepEqual(findMockCalls(src), [
      { line: 2, id: 'ioredis' },
      { line: 3, id: '../logger.js' },
    ]);
  });

  it('ignores a call mentioned in a comment or inside a string', () => {
    const src = [
      "// vi.mock('ioredis')",
      'const note = "vi.mock(\'viem\')";',
      "vi.mock('frontend-lib');",
    ].join('\n');
    assert.deepEqual(findMockCalls(src), [{ line: 3, id: 'frontend-lib' }]);
  });
});

describe('findTestBlocks', () => {
  it('measures a plain test body', () => {
    const src = ["it('does a thing', () => {", '  expect(1).toBe(1);', '});'].join('\n');
    const [block] = findTestBlocks(src);
    assert.equal(block.startLine, 1);
    assert.equal(block.endLine, 3);
    assert.deepEqual(block.matchers, ['toBe']);
  });

  it('finds the body, not the case array, of it.each', () => {
    const src = [
      "it.each([{ a: 1 }, { a: 2 }])('case %s', ({ a }) => {",
      '  expect(a).toBeGreaterThan(0);',
      '});',
    ].join('\n');
    const [block] = findTestBlocks(src);
    assert.equal(block.endLine, 3);
    assert.deepEqual(block.matchers, ['toBeGreaterThan']);
  });

  it('is not fooled by braces inside strings', () => {
    const src = ["it('formats', () => {", "  expect(fmt('a{b}')).toBe('a{b}');", '});'].join('\n');
    const [block] = findTestBlocks(src);
    assert.equal(block.endLine, 3);
    assert.deepEqual(block.matchers, ['toBe']);
  });
});

describe('analyzeSource', () => {
  it('reports a storage mock as forbidden', () => {
    const v = analyzeSource("vi.mock('ioredis');\nit('x', () => { expect(1).toBe(1); });");
    assert.equal(v.filter((x) => x.rule === 'forbidden-mock').length, 1);
  });

  it('reports ioredis-mock as a forbidden library', () => {
    const v = analyzeSource("import Redis from 'ioredis-mock';");
    assert.equal(
      v.some((x) => x.rule === 'storage-mock-library'),
      true,
    );
  });

  it('accepts a test that asserts observable effects', () => {
    const src = [
      "it('pays the winner', async () => {",
      '  await resolveDuel(ctx, id);',
      '  expect(await usdc.balanceOf(winner)).toBe(975n);',
      '});',
    ].join('\n');
    assert.deepEqual(analyzeSource(src), []);
  });

  it('flags call-only assertions as a change detector', () => {
    const src = [
      "it('calls redis', async () => {",
      '  await save(id);',
      "  expect(redis.set).toHaveBeenCalledWith('k', 'v');",
      '});',
    ].join('\n');
    const v = analyzeSource(src);
    assert.equal(
      v.some((x) => x.rule === 'call-only-assertions'),
      true,
    );
  });

  it('accepts a type-level assertion with generic arguments', () => {
    const src = [
      "it('brands are distinct', () => {",
      '  expectTypeOf<DuelId>().not.toEqualTypeOf<Address>();',
      '});',
    ].join('\n');
    assert.deepEqual(analyzeSource(src), []);
  });

  it('accepts a fast-check property assertion', () => {
    const src = [
      "it('holds for every seed', () => {",
      '  fc.assert(fc.property(fc.integer(), (seed) => winner(seed) > 0));',
      '});',
    ].join('\n');
    assert.deepEqual(analyzeSource(src), []);
  });

  it('accepts an assertion helper named under the convention', () => {
    const src = [
      "it('reverts on zero address', async () => {",
      "  await expectZeroAddressRevert(0, '_owner');",
      '});',
    ].join('\n');
    assert.deepEqual(analyzeSource(src), []);
  });

  it('accepts a Playwright wait that rejects on timeout', () => {
    // waitForURL/waitForResponse/waitForFunction reject when the condition is not
    // met: a test whose only statement is one of them CAN fail. Reading them as
    // "no assertion" was the gate crying wolf on seven e2e specs.
    for (const wait of [
      "await page.waitForURL('**/duel');",
      "await page.waitForResponse('**/api/duel');",
      'await page.waitForFunction(() => window.ready === true);',
      "await page.waitForSelector('[data-testid=board]');",
      "await page.waitForLoadState('networkidle');",
      "await page.waitForEvent('download');",
    ]) {
      const src = ["test('navigates', async ({ page }) => {", `  ${wait}`, '});'].join('\n');
      assert.deepEqual(analyzeSource(src), [], `expected no finding for: ${wait}`);
    }
  });

  it('does not read a skipped declaration as a test body', () => {
    // `test.skip(condition, reason)` has no body. The parser used to latch onto
    // the next `=>` in the file — a sibling `test.step` — and report that step's
    // contents as the skipped test's, producing a no-assertion finding at the
    // `test.skip` line for a test that does assert further down.
    const src = [
      "test('skipped one', async ({ page }) => {",
      '  test.skip(',
      '    true,',
      "    'BLOCKED-BY: upstream',",
      '  );',
      "  await test.step('Pre-fund', async () => {",
      '    await deposit();',
      '  });',
      "  await expect(page.getByText('listo')).toBeVisible();",
      '});',
    ].join('\n');
    assert.deepEqual(analyzeSource(src), []);
  });

  it('still flags a genuinely empty test', () => {
    // The counterpart to the two exemptions above: a body that only comments out
    // its assertions must keep failing.
    const src = [
      "it('INT.2 — exits 0', () => {",
      '  // cannot simulate an empty pipe here, so this is skipped',
      '});',
    ].join('\n');
    const v = analyzeSource(src);
    assert.equal(
      v.some((x) => x.rule === 'no-assertion'),
      true,
    );
  });

  it('still flags a helper-shaped call whose name is outside the convention', () => {
    const src = [
      "it('moves the bot paddle', () => {",
      "  runBotPaddleMoveTest(2, 'p2Y');",
      '});',
    ].join('\n');
    const v = analyzeSource(src);
    assert.equal(
      v.some((x) => x.rule === 'no-assertion'),
      true,
    );
  });

  it('flags a test with no assertion at all', () => {
    const src = ["it('does nothing', async () => {", '  await save(id);', '});'].join('\n');
    const v = analyzeSource(src);
    assert.equal(
      v.some((x) => x.rule === 'no-assertion'),
      true,
    );
  });

  it('flags a test body over the line budget, with its measured size', () => {
    const body = Array.from({ length: 50 }, (_, i) => `  const v${i} = ${i};`).join('\n');
    const src = ["it('too big', () => {", body, '  expect(1).toBe(1);', '});'].join('\n');
    const v = analyzeSource(src).find((x) => x.rule === 'test-too-long');
    assert.ok(v, 'expected test-too-long');
    assert.ok(Number(v.detail.split(' ')[0]) >= 50, v.detail);
  });
});

describe('baseline ratchet', () => {
  const results = [
    { file: 'a.test.ts', violations: [{ rule: 'forbidden-mock' }, { rule: 'forbidden-mock' }] },
    { file: 'b.test.ts', violations: [{ rule: 'test-too-long' }] },
  ];

  it('counts per file and rule', () => {
    assert.deepEqual(toBaseline(results), {
      'a.test.ts': { 'forbidden-mock': 2 },
      'b.test.ts': { 'test-too-long': 1 },
    });
  });

  it('reports a growth as an increase and a removal as a decrease', () => {
    const baseline = { 'a.test.ts': { 'forbidden-mock': 1 }, 'b.test.ts': { 'test-too-long': 2 } };
    const { increases, decreases } = diffBaseline(baseline, toBaseline(results));
    assert.deepEqual(increases, [{ file: 'a.test.ts', rule: 'forbidden-mock', was: 1, now: 2 }]);
    assert.deepEqual(decreases, [{ file: 'b.test.ts', rule: 'test-too-long', was: 2, now: 1 }]);
  });

  it('reports a brand new file as an increase', () => {
    const { increases } = diffBaseline({}, { 'c.test.ts': { 'no-assertion': 1 } });
    assert.deepEqual(increases, [{ file: 'c.test.ts', rule: 'no-assertion', was: 0, now: 1 }]);
  });
});

describe('CLI on a fixture tree', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-hygiene-'));
  after(() => fs.rmSync(root, { recursive: true, force: true }));

  const write = (rel, content) => {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };
  const run = (...args) => {
    try {
      return {
        code: 0,
        out: execFileSync(process.execPath, [SCRIPT, '--root', root, ...args], {
          encoding: 'utf8',
        }),
      };
    } catch (err) {
      return { code: err.status ?? 1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
    }
  };

  write('src/good.test.ts', "it('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n");
  write('scripts/test-hygiene-baseline.json', JSON.stringify({ version: 1, counts: {} }));

  it('passes on a clean tree', () => {
    assert.equal(run().code, 0);
  });

  it('fails when a forbidden mock is added', () => {
    write('src/bad.test.ts', "vi.mock('ioredis');\nit('x', () => {\n  expect(1).toBe(1);\n});\n");
    const { code, out } = run();
    assert.equal(code, 1);
    assert.match(out, /src\/bad\.test\.ts: forbidden-mock 0 → 1/);
    fs.rmSync(path.join(root, 'src/bad.test.ts'));
  });

  it('rewrites the baseline with --update-baseline and accepts it afterwards', () => {
    write('src/bad.test.ts', "vi.mock('ioredis');\nit('x', () => {\n  expect(1).toBe(1);\n});\n");
    assert.equal(run('--update-baseline').code, 0);
    const baseline = JSON.parse(
      fs.readFileSync(path.join(root, 'scripts/test-hygiene-baseline.json'), 'utf8'),
    );
    assert.equal(baseline.counts['src/bad.test.ts']['forbidden-mock'], 1);
    assert.equal(run().code, 0);
    fs.rmSync(path.join(root, 'src/bad.test.ts'));
  });

  it('reports KPIs without failing', () => {
    const { code, out } = run('--report');
    assert.equal(code, 0);
    assert.match(out, /test files scanned\s+1/);
  });

  it('exits 2 when the baseline is missing', () => {
    fs.rmSync(path.join(root, 'scripts/test-hygiene-baseline.json'));
    assert.equal(run().code, 2);
  });
});
