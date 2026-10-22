#!/usr/bin/env node

/**
 * check-test-hygiene — deterministic enforcement of the testing standard in
 * `docs/testing/TESTING-GUIDELINES.md` (rules T1, T2, T3, T12).
 *
 * WHY THIS EXISTS
 * The standard was adopted from the Primo anti-AI-slop methodology: exercise the
 * highest level that can observe the behaviour, with the fewest mocks possible.
 * Prose in a skill does not survive contact with agents — the repo itself is the
 * prompt, and 739 test files already exist. This gate is the "feedback" half:
 * without it, a new `vi.mock('ioredis')` looks exactly like the 596 that were
 * already there and nobody notices until a production incident proves the mock
 * was lying.
 *
 * WHY A RATCHET INSTEAD OF A BIG BANG
 * Rewriting 144k lines of test code in one PR is unreviewable and would stall the
 * project. The committed baseline (`scripts/test-hygiene-baseline.json`) records
 * today's violations per file; the gate fails when a count GROWS and reports when
 * it SHRINKS so the baseline can be tightened in the same commit that removed the
 * violation. The ratchet only turns one way.
 *
 * WHAT IT CHECKS
 *   1. forbidden-mock        — `vi.mock`/`jest.mock` of our own source, of storage
 *                              (Redis), of the chain client (viem/wagmi), or of
 *                              the logger. These replace the product with an
 *                              assertion about the product.
 *   2. storage-mock-library  — `ioredis-mock` (deprecated upstream, diverges from
 *                              the wire protocol; the real-Redis wire tier exists).
 *   3. call-only-assertions  — a test whose every matcher is `toHaveBeenCalled*`:
 *                              a change detector, not a behaviour test (T2).
 *   4. test-too-long         — a test body over 45 lines (T3) means it covers more
 *                              than one behaviour.
 *   5. no-assertion          — a `it`/`test` block with no matcher at all (T12).
 *   6. test-too-long-critical— a body over 80 lines: certainly several behaviours.
 *
 * SEVERITY AND WHY IT MATTERS FOR THE RATCHET
 * `error` rules fail the gate on growth: mocking storage or our own source, the
 * deprecated mock library, and a test that cannot fail are never acceptable.
 * `warn` rules are counted and reported but never fail: whether a 50-line test or
 * an assertion on a boundary fake is wrong depends on what it observes, and that
 * is a judgement call — a gate that cries wolf gets bypassed.
 *
 * WHAT IT DELIBERATELY DOES NOT CHECK
 * Semantic rules (DAMP vs DRY, equivalence classes, "is this test worth writing")
 * are not decidable by grep; they belong to review and to T8 in the PR template.
 * False negatives here are far cheaper than false positives that teach people to
 * ignore the gate.
 *
 * USAGE
 *   node scripts/check-test-hygiene.mjs                  # gate against baseline
 *   node scripts/check-test-hygiene.mjs --report         # KPIs, never fails
 *   node scripts/check-test-hygiene.mjs --update-baseline # rewrite the baseline
 *   node scripts/check-test-hygiene.mjs --json           # machine output
 *   node scripts/check-test-hygiene.mjs --root <dir>     # fixtures (tests)
 *
 * Exit codes: 0 ok, 1 regression(s) against the baseline, 2 usage/configuration.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const BASELINE_FILE = 'scripts/test-hygiene-baseline.json';

/** A test body over this many lines is reported (T3 target is 30–45). */
export const MAX_TEST_LINES = 45;
/** Over this many lines it is certainly more than one behaviour. */
export const CRITICAL_TEST_LINES = 80;

const TEST_FILE_RE = /\.(test|spec)\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

/** Rules that fail the gate on growth. Everything else is reported, never gated. */
export const RULE_SEVERITY = Object.freeze({
  'forbidden-mock': 'error',
  'storage-mock-library': 'error',
  'no-assertion': 'error',
  'call-only-assertions': 'warn',
  'test-too-long': 'warn',
  'test-too-long-critical': 'error',
});

/**
 * Module ids whose mocking is forbidden, by category. Anything resolving inside
 * our own source is forbidden separately (`isOwnSource`), because a test that
 * mocks our own module is asserting the call graph instead of the behaviour.
 */
const FORBIDDEN_MOCK_CATEGORIES = [
  {
    category: 'storage',
    re: /(^|\/)(ioredis|redis|redis-client|memurai)(\/|$)/,
    why: 'storage must be real (wire tier) or replaced by a seam in production code',
  },
  {
    category: 'chain',
    re: /(^|\/)(viem|wagmi|@wagmi\/core|@sky-mavis\/tanto-widget)(\/|$)/,
    why: 'the chain client is the system under test; use a fork or an EIP-1193 fake at the edge',
  },
  {
    category: 'logger',
    re: /(^|\/)(logger|wide-logger)(\.(js|ts|mjs|cjs))?$/,
    why: 'a logger has no behaviour worth faking; watch the wide event through a sink instead',
  },
];

const STORAGE_MOCK_LIBRARY_RE = /['"]ioredis-mock['"]/;

/** Matchers that assert how the code talked to something, not what happened. */
const CALL_ONLY_MATCHER_RE = /^toHaveBeen/;

/**
 * Assertion matchers in the three styles this repo uses: vitest/jest
 * (`expect(x).toBe(y)`), chai over Hardhat (`expect(x).to.be.revertedWithCustomError`)
 * and node:assert (`assert.equal(a, b)`). A block that shows none of them cannot
 * fail, which is worse than no test (T12).
 *
 * Assertion *helpers* are counted too, under one naming convention:
 * `expect*`, `assert*`, `check*`, `ensure*`, `verify*` — so `checkInvariant(...)`
 * and `expectZeroAddressRevert(...)` count, because they are the money suite's
 * real assertions and flagging them taught people to ignore the gate. The
 * convention is normative (docs/testing/TESTING-GUIDELINES.md T12): a helper that
 * asserts must be named like it, or the gate cannot see it.
 */
export function findAssertions(body) {
  const matchers = [];
  // Type arguments are allowed between the matcher and the call:
  // expectTypeOf<T>().toEqualTypeOf<U>() is the assertion that pins a brand.
  for (const m of body.matchAll(/\.(to[A-Za-z]+)(?:\s*<[^<>]*>)?\s*\(/g)) matchers.push(m[1]);
  for (const m of body.matchAll(/\.to\.(?:be\.)?([A-Za-z][A-Za-z0-9_]*)/g)) matchers.push(m[1]);
  const assertCalls = (body.match(/\bassert\.[A-Za-z]+\s*\(/g) ?? []).length;
  const helpers = [
    ...body.matchAll(/\b(expect|assert|check|ensure|verify)[A-Z][A-Za-z0-9_]*\s*\(/g),
  ];
  // fast-check asserts the property itself: fc.assert(fc.property(...)).
  const propertyAsserts = [...body.matchAll(/\bfc\.(?:async)?[Aa]ssert\s*\(/g)];
  // Playwright's wait family REJECTS when the condition is not met, so a test whose
  // only statement is one of these can fail. Reading them as "no assertion" was the
  // gate crying wolf on seven e2e specs. The list is the Playwright API surface, not
  // a wildcard, so a local `waitForDuel()` helper stays uncredited.
  const playwrightWaits = [
    ...body.matchAll(/\b\w+\.waitFor(?:URL|Response|Function|Selector|LoadState|Event)\s*\(/g),
  ];
  return {
    matchers,
    assertCalls,
    helperCalls: helpers.length + propertyAsserts.length + playwrightWaits.length,
  };
}

/* ------------------------------------------------------------------ parsing */

/**
 * Blank out comments and string/template literals while preserving byte offsets
 * and newlines. Sans this, `vi.mock('...')` inside a comment or a documented
 * counter-example would be counted as a violation, and brace counting would be
 * fooled by `{` inside a string.
 */
export function sanitize(src) {
  const out = src.split('');
  let state = 'code'; // code | line | block | single | double | template
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (state === 'code') {
      if (c === '/' && n === '/') {
        state = 'line';
        out[i] = ' ';
      } else if (c === '/' && n === '*') {
        state = 'block';
        out[i] = ' ';
      } else if (c === "'") {
        state = 'single';
        out[i] = ' ';
      } else if (c === '"') {
        state = 'double';
        out[i] = ' ';
      } else if (c === '`') {
        state = 'template';
        out[i] = ' ';
      }
      continue;
    }
    if (state === 'line') {
      if (c === '\n') state = 'code';
      else out[i] = ' ';
      continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') {
        out[i] = ' ';
        out[i + 1] = ' ';
        i++;
        state = 'code';
      } else if (c !== '\n') out[i] = ' ';
      continue;
    }
    // inside a string or template literal
    if (escaped) {
      escaped = false;
      if (c !== '\n') out[i] = ' ';
      continue;
    }
    if (c === '\\') {
      escaped = true;
      out[i] = ' ';
      continue;
    }
    const closes =
      (state === 'single' && c === "'") ||
      (state === 'double' && c === '"') ||
      (state === 'template' && c === '`');
    if (closes) {
      state = 'code';
      out[i] = ' ';
      continue;
    }
    if (c !== '\n') out[i] = ' ';
  }
  return out.join('');
}

function lineIndex(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1; // 1-indexed
  };
}

/**
 * Was this module id resolvable inside our own source? `@/x`, `~/x`, and any
 * relative id all are (the `@/` alias maps to `apps/web/src`); bare package ids
 * are third-party and not our source.
 */
export function isOwnSource(id) {
  return id.startsWith('@/') || id.startsWith('~/') || id.startsWith('.');
}

export function classifyMock(id) {
  for (const { category, re, why } of FORBIDDEN_MOCK_CATEGORIES) {
    if (re.test(id)) return { rule: 'forbidden-mock', category, why };
  }
  if (isOwnSource(id)) {
    return {
      rule: 'forbidden-mock',
      category: 'own-source',
      why: 'mocking our own module asserts the call graph, not the behaviour; add a seam in production code',
    };
  }
  return null;
}

/**
 * Every `vi.mock`/`jest.mock` call with the module id it targets. The regex runs
 * over the raw text (the id lives inside a string literal, which `sanitize`
 * blanks) and each hit is cross-checked against the sanitized text so a call
 * mentioned in a comment or a string is not counted.
 */
export function findMockCalls(rawSrc) {
  const clean = sanitize(rawSrc);
  const at = lineIndex(rawSrc);
  const re = /\b(vi|jest)\.mock\s*\(\s*(['"`])([^'"`\n]*)\2/g;
  const calls = [];
  for (const m of rawSrc.matchAll(re)) {
    if (clean[m.index] !== 'v' && clean[m.index] !== 'j') continue;
    calls.push({ line: at(m.index), id: m[3] });
  }
  return calls;
}

/**
 * Test blocks as `{ startLine, endLine, matchers }`, using brace depth over the
 * sanitized text so `{` inside strings and comments cannot end a block early.
 * A block starts at `it(...)`/`test(...)` (including modifiers such as
 * `it.each([...])(` ) and ends when depth returns to its starting level.
 */
export function findTestBlocks(rawSrc) {
  const clean = sanitize(rawSrc);
  const at = lineIndex(clean);
  const depth = new Array(clean.length + 1).fill(0);
  for (let i = 0; i < clean.length; i++) {
    depth[i + 1] = depth[i] + (clean[i] === '{' ? 1 : clean[i] === '}' ? -1 : 0);
  }
  // The negative lookbehind excludes member calls: `pattern.test(line)` is a
  // regex call, not a test block. Without it, every `.test(...)` in a helper is
  // reported as an assertion-less test.
  const re = /(?<!\.)\b(it|test)(\.(each|skip|todo|only|concurrent|fails|sequential))*\s*\(/g;
  const blocks = [];
  for (const m of clean.matchAll(re)) {
    const after = m.index + m[0].length;

    // Does this call carry its own function argument? `test.skip(condition, reason)`
    // and `it.todo('name')` are DECLARATIONS with no body: searching forward for the
    // next `=>` used to latch onto a sibling `test.step` and report that step's
    // contents as the skipped test's, flagging a test that was never going to run.
    // `it.each([...])('name', fn)` is the exception: its body lives in a SECOND call,
    // after the table's own argument list closes.
    let paren = 0;
    let callEnd = -1;
    for (let i = after - 1; i < clean.length; i++) {
      if (clean[i] === '(') paren++;
      else if (clean[i] === ')') {
        paren--;
        if (paren === 0) {
          callEnd = i;
          break;
        }
      }
    }
    const ownArgs = callEnd === -1 ? '' : clean.slice(after, callEnd);
    const carriesFunction = /=>|\bfunction\b/.test(ownArgs);
    const isTable = /\.each\s*\($/.test(m[0]);
    if (!carriesFunction && !isTable) continue;

    // The body brace is the first one after `=>`; falling back to the first brace
    // after the call keeps `function () {` bodies working. `it.each([{...}])('x',
    // () => {` would otherwise be read as the array literal.
    const arrow = clean.indexOf('=>', after);
    let open = arrow === -1 ? clean.indexOf('{', after) : clean.indexOf('{', arrow);
    if (open === -1) open = clean.indexOf('{', after);
    if (open === -1) continue;
    const startDepth = depth[open] + 1;
    let close = -1;
    for (let i = open + 1; i < clean.length; i++) {
      if (depth[i + 1] < startDepth) {
        close = i;
        break;
      }
    }
    if (close === -1) continue;
    const startLine = at(m.index);
    const endLine = at(close);
    const body = rawSrc.slice(m.index, close + 1);
    const { matchers, assertCalls, helperCalls } = findAssertions(body);
    blocks.push({
      startLine,
      endLine,
      lines: endLine - startLine + 1,
      matchers,
      assertCalls,
      helperCalls,
    });
  }
  return blocks;
}

/** Violations in one file. Pure: no I/O, so the tests can drive it directly. */
export function analyzeSource(rawSrc) {
  const violations = [];
  for (const { line, id } of findMockCalls(rawSrc)) {
    const hit = classifyMock(id);
    if (hit) {
      violations.push({ rule: hit.rule, line, detail: `${hit.category}: "${id}" — ${hit.why}` });
    }
  }
  const rawLines = rawSrc.split('\n');
  const cleanLines = sanitize(rawSrc).split('\n');
  rawLines.forEach((line, i) => {
    // The specifier lives in a string literal, so it is only visible in the raw
    // line; requiring a real import/require on the sanitized line keeps a
    // commented-out mention from counting.
    if (
      /\b(import|require|from)\b/.test(cleanLines[i] ?? '') &&
      STORAGE_MOCK_LIBRARY_RE.test(line)
    ) {
      violations.push({
        rule: 'storage-mock-library',
        line: i + 1,
        detail: 'ioredis-mock is deprecated upstream and diverges from Redis wire semantics',
      });
    }
  });
  for (const block of findTestBlocks(rawSrc)) {
    if (block.lines > CRITICAL_TEST_LINES) {
      violations.push({
        rule: 'test-too-long-critical',
        line: block.startLine,
        detail: `${block.lines} lines — split it: one behaviour per test (target 30-${MAX_TEST_LINES})`,
      });
    } else if (block.lines > MAX_TEST_LINES) {
      violations.push({
        rule: 'test-too-long',
        line: block.startLine,
        detail: `${block.lines} lines (target 30-${MAX_TEST_LINES})`,
      });
    }
    if (block.matchers.length === 0 && block.assertCalls === 0 && block.helperCalls === 0) {
      violations.push({
        rule: 'no-assertion',
        line: block.startLine,
        detail: 'test block has no matcher: a test that cannot fail is worse than no test',
      });
    } else if (
      block.assertCalls === 0 &&
      block.matchers.length > 0 &&
      block.matchers.every((m) => CALL_ONLY_MATCHER_RE.test(m))
    ) {
      violations.push({
        rule: 'call-only-assertions',
        line: block.startLine,
        detail: `only asserts calls (${[...new Set(block.matchers)].join(', ')}); assert the observable effect`,
      });
    }
  }
  return violations;
}

/* ------------------------------------------------------------- file walking */

function listTestFiles(root, { tracked = true } = {}) {
  let files = [];
  if (tracked) {
    try {
      const out = execFileSync(
        'git',
        [
          'ls-files',
          '-z',
          '--',
          '*.test.ts',
          '*.test.tsx',
          '*.spec.ts',
          '*.spec.tsx',
          '*.test.mts',
          '*.test.js',
          '*.test.mjs',
        ],
        {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        },
      );
      files = out.split('\0').filter(Boolean);
    } catch {
      tracked = false;
    }
  }
  if (!tracked) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === '.next' ||
          entry.name === 'dist'
        )
          continue;
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(abs);
        else if (TEST_FILE_RE.test(entry.name))
          files.push(path.relative(root, abs).split(path.sep).join('/'));
      }
    };
    walk(root);
  }
  return files
    .filter((f) => TEST_FILE_RE.test(f))
    .filter((f) => !f.startsWith('.git/') && !f.includes('node_modules/'))
    .sort();
}

/* ---------------------------------------------------------------- baseline */

export function toBaseline(results) {
  /** @type {Record<string, Record<string, number>>} */
  const counts = {};
  for (const { file, violations } of results) {
    for (const v of violations) {
      counts[file] ??= {};
      counts[file][v.rule] = (counts[file][v.rule] ?? 0) + 1;
    }
  }
  const sorted = {};
  for (const file of Object.keys(counts).sort()) {
    sorted[file] = {};
    for (const rule of Object.keys(counts[file]).sort()) sorted[file][rule] = counts[file][rule];
  }
  return sorted;
}

/** `{ increases: [...], decreases: [...], addedFiles: [...], removedFiles: [...] }` */
export function diffBaseline(baseline, current) {
  const increases = [];
  const decreases = [];
  for (const [file, rules] of Object.entries(current)) {
    for (const [rule, count] of Object.entries(rules)) {
      const was = baseline[file]?.[rule] ?? 0;
      if (count > was) increases.push({ file, rule, was, now: count });
      else if (count < was) decreases.push({ file, rule, was, now: count });
    }
  }
  for (const [file, rules] of Object.entries(baseline)) {
    for (const [rule, was] of Object.entries(rules)) {
      if (!current[file]?.[rule]) decreases.push({ file, rule, was, now: 0 });
    }
  }
  return { increases, decreases };
}

/* --------------------------------------------------------------------- CLI */

function parseArgs(argv) {
  const args = { mode: 'gate', json: false, root: REPO_ROOT };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--update-baseline') args.mode = 'update';
    else if (a === '--report') args.mode = 'report';
    else if (a === '--json') args.json = true;
    else if (a === '--root') args.root = path.resolve(argv[++i] ?? '');
    else if (a === '--help' || a === '-h') args.mode = 'help';
    else {
      console.error(`check-test-hygiene: unknown argument "${a}"`);
      process.exit(2);
    }
  }
  return args;
}

function scan(root, { tracked }) {
  const files = listTestFiles(root, { tracked });
  const results = [];
  for (const file of files) {
    let src;
    try {
      src = fs.readFileSync(path.join(root, file), 'utf8');
    } catch {
      continue;
    }
    const violations = analyzeSource(src);
    if (violations.length) results.push({ file, violations });
  }
  return { files, results };
}

function report({ files, results }, root) {
  const byRule = {};
  for (const { violations } of results) {
    for (const v of violations) byRule[v.rule] = (byRule[v.rule] ?? 0) + 1;
  }
  const mocked = new Set();
  for (const { file, violations } of results) {
    if (violations.some((v) => v.rule === 'forbidden-mock')) mocked.add(file);
  }
  const wireOrE2E = files.filter((f) => /\.wire\.test\.|e2e|\.spec\.ts$/.test(f)).length;
  const kpis = {
    root,
    testFiles: files.length,
    filesWithForbiddenMocks: mocked.size,
    forbiddenMockRatio: files.length ? Number((mocked.size / files.length).toFixed(3)) : 0,
    realInfraTestFiles: wireOrE2E,
    violations: byRule,
    totalViolations: Object.values(byRule).reduce((a, b) => a + b, 0),
  };
  console.log('Test hygiene — KPIs');
  console.log(`  test files scanned               ${kpis.testFiles}`);
  console.log(
    `  files with forbidden mocks       ${kpis.filesWithForbiddenMocks} (${(kpis.forbiddenMockRatio * 100).toFixed(1)}%)`,
  );
  console.log(`  wire/e2e files                   ${kpis.realInfraTestFiles}`);
  for (const rule of Object.keys(RULE_SEVERITY)) {
    console.log(
      `  ${rule.padEnd(24)} [${RULE_SEVERITY[rule].padEnd(5)}] ${kpis.violations[rule] ?? 0}`,
    );
  }
  console.log(`  total violations                 ${kpis.totalViolations}`);
  return kpis;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'help') {
    console.log(
      'Usage: node scripts/check-test-hygiene.mjs [--report] [--update-baseline] [--json] [--root <dir>]',
    );
    return 0;
  }
  const tracked = args.root === REPO_ROOT;
  const scanned = scan(args.root, { tracked });

  if (args.json && args.mode !== 'gate') {
    console.log(JSON.stringify(report(scanned, args.root), null, 2));
    return 0;
  }
  if (args.mode === 'report') {
    report(scanned, args.root);
    return 0;
  }

  const current = toBaseline(scanned.results);
  const baselinePath = path.join(args.root, BASELINE_FILE);

  if (args.mode === 'update') {
    const payload = {
      version: 1,
      generatedAt: new Date().toISOString(),
      what: 'Ratchet baseline for scripts/check-test-hygiene.mjs — see docs/testing/TESTING-GUIDELINES.md §9. Never hand-edit: run `pnpm test:hygiene --update-baseline`.',
      counts: current,
    };
    fs.writeFileSync(baselinePath, `${JSON.stringify(payload, null, 2)}\n`);
    const total = Object.values(current).reduce(
      (sum, rules) => sum + Object.values(rules).reduce((a, b) => a + b, 0),
      0,
    );
    console.log(
      `check-test-hygiene: baseline written to ${BASELINE_FILE} (${Object.keys(current).length} files, ${total} violations)`,
    );
    return 0;
  }

  if (!fs.existsSync(baselinePath)) {
    console.error(
      `check-test-hygiene: missing ${BASELINE_FILE}. Generate it with \`pnpm test:hygiene --update-baseline\`.`,
    );
    return 2;
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')).counts ?? {};
  const { increases, decreases } = diffBaseline(baseline, current);
  const blocking = increases.filter((d) => RULE_SEVERITY[d.rule] === 'error');
  const advisory = increases.filter((d) => RULE_SEVERITY[d.rule] !== 'error');

  if (args.json) console.log(JSON.stringify({ blocking, advisory, decreases }, null, 2));
  else {
    for (const d of decreases) {
      console.log(
        `  baseline can shrink: ${d.file} ${d.rule} ${d.was} → ${d.now} (run --update-baseline)`,
      );
    }
    for (const d of advisory) {
      console.log(`  advisory (${d.rule}): ${d.file} ${d.was} → ${d.now}`);
    }
    if (blocking.length) {
      const increases = blocking;
      console.error(
        `\ncheck-test-hygiene: ${increases.length} new violation(s) — docs/testing/TESTING-GUIDELINES.md`,
      );
      for (const d of increases.slice(0, 40)) {
        console.error(`  ${d.file}: ${d.rule} ${d.was} → ${d.now}`);
        const findings =
          scanned.results
            .find((r) => r.file === d.file)
            ?.violations.filter((v) => v.rule === d.rule) ?? [];
        for (const v of findings.slice(-(d.now - d.was))) {
          console.error(`      line ${v.line}: ${v.detail}`);
        }
      }
      if (increases.length > 40) console.error(`  … and ${increases.length - 40} more`);
      console.error('\nFix the test, or add a seam in production code. Do not lower the baseline.');
      return 1;
    }
    console.log('check-test-hygiene: no regressions against the baseline');
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
