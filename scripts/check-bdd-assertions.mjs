#!/usr/bin/env node
// BDD step gate — measured with the TypeScript compiler, not with braces and lines.
//
// Two dimensions, one shrinking ratchet:
//   then  a Then whose body asserts nothing: the scenario passes because nothing
//         is checked, not because the behaviour exists.
//   noop  a Given/When whose body does nothing at all: the scenario claims to act
//         or to set up state and then exercises nothing, so every Then after it
//         passes by starvation. This is the more severe of the two.
//
// Exit 0 = every vacuous step is already in the baseline (frozen debt, may only shrink)
// Exit 1 = a new one appeared (implement it, delete it, or explain it in the baseline)
//
// Usage:
//   node scripts/check-bdd-assertions.mjs             # gate
//   node scripts/check-bdd-assertions.mjs --generate   # rewrite the baseline
//
// Keys are `file::pattern`, never `file:line`: a formatter that shifts lines must
// not look like new debt. That mistake cost a red gate once already.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// TypeScript 7 ships no compiler API (7.1 will). These scripts need one, so
// they use the compatibility package Microsoft publishes for this transition.
const ts = require('@typescript/typescript6');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STEP_DIR = join(ROOT, 'specs', 'step-definitions');
const BASELINE = join(ROOT, 'specs', '.bdd-assertion-baseline.json');
const KEYWORDS = new Set(['Given', 'When', 'Then', 'And', 'But']);
const ACTIONS = new Set(['Given', 'When']);

// Signals that a body verifies something. Kept as substrings so the entries frozen
// in the baseline keep meaning the same thing, plus the helper calls this project uses.
const ASSERTING_SIGNALS = [
  'throw new Error',
  'throw new',
  'throw ',
  'expect(',
  'expect ',
  'assert(',
  'assert.',
  'assert ',
  'assertOutcome(',
  'assertValuesFromSeed(',
  'assertWinnerMatchesResolver(',
  'assertWinnerInSet(',
  'assertTiebreaker(',
  'strictEqual(',
  'deepStrictEqual(',
  'toBe(',
  'toEqual(',
  'toContain(',
  'toMatch(',
  'toBeTruthy(',
  'toBeFalsy(',
  'toBeGreaterThan(',
  'toBeLessThan(',
  'toBeNull(',
  'toBeDefined(',
];

const HELPER_CALL_SIGNALS = [
  'this.getActiveWorker()',
  'this.queue.',
  'this.duelCreatorInstance',
  'cancelEscrowReleased(',
  'validateWinnerResult(',
  'getDuel(',
  'worker.matchmaking.',
  'vault.get',
  'vault.getBalance',
  'vault.getUsdcBalance',
  'vault.setPlayerInDuel',
];

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

/** true when the body contains no statement able to change or read anything */
function isNoop(bodyText) {
  const inner = stripComments(bodyText);
  // drop the arrow/function signature and the braces themselves
  const meaningful = inner
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !/^(Given|When|Then|And|But)\s*\(/.test(l) &&
        !/^(async\s+)?function\s*[\w$]*\s*\(/.test(l) &&
        !/^(async\s+)?\(?[^()]*\)?\s*=>\s*\{?$/.test(l) &&
        !/^[{}();,]*$/.test(l),
    )
    .join('\n');
  if (!meaningful) return true;
  return !/[A-Za-z_$][\w$]*\s*\(|=[^=]|\bawait\b|\bthrow\b|\breturn\b/.test(
    meaningful.replace(/=>/g, ''),
  );
}

function asserts(bodyText) {
  for (const s of ASSERTING_SIGNALS) if (bodyText.includes(s)) return true;
  for (const s of HELPER_CALL_SIGNALS) if (bodyText.includes(s)) return true;
  return false;
}

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

/** every registered step in one file, with the compiler's exact boundaries */
function stepsIn(file) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found = [];
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const call = stmt.expression;
    if (!ts.isCallExpression(call)) continue;
    if (!ts.isIdentifier(call.expression) || !KEYWORDS.has(call.expression.text)) continue;
    if (call.arguments.length < 2) continue;
    const body = call.arguments[call.arguments.length - 1];
    if (!ts.isFunctionLike(body)) continue;
    const keyword = call.expression.text;
    found.push({
      file: relative(ROOT, file).replace(/\\/g, '/'),
      keyword,
      pattern: text
        .slice(call.arguments[0].getStart(sf), call.arguments[0].end)
        .replace(/\s+/g, ' '),
      bodyText: text.slice(body.getStart(sf), body.end),
      line: text.slice(0, stmt.getStart(sf)).split('\n').length,
    });
  }
  return found;
}

function classify(step) {
  if (step.keyword === 'Then') return asserts(step.bodyText) ? null : 'thenSteps';
  if (ACTIONS.has(step.keyword)) return isNoop(step.bodyText) ? 'noop' : null;
  // And/But inherit the previous keyword's meaning; treated as noop only when empty
  return isNoop(step.bodyText) ? 'noop' : null;
}

function collect() {
  const violations = [];
  let steps = 0;
  for (const file of walk(STEP_DIR)) {
    for (const step of stepsIn(file)) {
      steps++;
      const kind = classify(step);
      if (kind) violations.push({ kind, ...step, key: `${step.file}::${step.pattern}` });
    }
  }
  return { violations, steps };
}

function loadBaseline() {
  if (!existsSync(BASELINE)) return { thenSteps: [], noop: [] };
  const raw = JSON.parse(readFileSync(BASELINE, 'utf8'));
  // accept the previous shape (array of file:line strings) so the gate never breaks
  if (Array.isArray(raw)) return { thenSteps: raw, noop: [] }; // oldest shape: file:line strings
  // `then` is accepted here so a baseline written before the rename still loads
  return { thenSteps: raw.thenSteps ?? raw.then ?? [], noop: raw.noop ?? [] };
}

const argv = process.argv.slice(2);

if (argv.includes('--generate')) {
  const { violations, steps } = collect();
  const next = {
    version: 3,
    note: 'Frozen vacuous steps. Keys are file::pattern. This list may only shrink.',
    thenSteps: violations
      .filter((v) => v.kind === 'thenSteps')
      .map((v) => v.key)
      .sort(),
    noop: violations
      .filter((v) => v.kind === 'noop')
      .map((v) => v.key)
      .sort(),
  };
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(
    `Generated baseline: thenSteps=${next.thenSteps.length} noop=${next.noop.length} (scanned ${steps} steps)`,
  );
  process.exit(0);
}

const { violations, steps } = collect();
const baseline = loadBaseline();
const known = { thenSteps: new Set(baseline.thenSteps), noop: new Set(baseline.noop) };
const fresh = violations.filter((v) => !known[v.kind].has(v.key));

console.log('BDD Assertion Gate');
console.log(`  Steps scanned: ${steps}`);
console.log(
  `  Then without an assertion: ${violations.filter((v) => v.kind === 'thenSteps').length}`,
);
console.log(`  Given/When that do nothing: ${violations.filter((v) => v.kind === 'noop').length}`);
console.log(`  Baseline: thenSteps=${baseline.thenSteps.length} noop=${baseline.noop.length}`);
console.log(`  New violations: ${fresh.length}`);

if (fresh.length) {
  console.log('\nNEW vacuous steps (not in the baseline):');
  for (const v of fresh) console.log(`  [${v.kind}] ${v.file}:${v.line}  ${v.pattern}`);
  console.log('\nEither implement a real assertion, or add to the baseline.');
  process.exit(1);
}

console.log('\nGate PASSED — no new vacuous steps.');

// ── Origin of the truth (reported, not gated) ─────────────────────────────
//
// "The step compares something" is not "the step compares something the system
// produced". A Then that only reads fields the scenario itself wrote into the world
// verifies the test, not the code. This is printed on every run so the number
// cannot quietly rot, but it does not block: a world field is legitimate when a
// production call wrote it, and that cannot be decided by reading one step.

const PRODUCTION_SOURCES = ['worker.', 'testCapa1', 'sessionManager'];
const allSteps = [];
for (const file of walk(STEP_DIR)) {
  for (const step of stepsIn(file)) {
    if (step.keyword !== 'Then' || !asserts(step.bodyText)) continue;
    const reads = [
      ...new Set([...step.bodyText.matchAll(/this\.state\.([A-Za-z0-9_]+)/g)].map((m) => m[1])),
    ];
    const fromProduction = PRODUCTION_SOURCES.some(
      (s) => step.bodyText.includes(`this.state.${s}`) || step.bodyText.includes(s),
    );
    const worldFields = reads.filter((r) => !/^(worker|testCapa1|sessionManager)$/.test(r));
    allSteps.push({ fromProduction, worldFields });
  }
}
const asserting = allSteps.length;
const fromProd = allSteps.filter((s) => s.fromProduction).length;
const worldOnly = allSteps.filter((s) => !s.fromProduction && s.worldFields.length).length;
const pure = asserting - fromProd - worldOnly;
const pct = (n) => `${((n / Math.max(asserting, 1)) * 100).toFixed(1)}%`;
console.log('\nOrigin of the compared value (Then steps that assert):');
console.log(
  `  reads production code (worker/testCapa1/sessionManager): ${fromProd}  ${pct(fromProd)}`,
);
console.log(
  `  reads ONLY scenario fields (this.state.*):               ${worldOnly}  ${pct(worldOnly)}`,
);
console.log(`  reads neither (pure function or a literal):              ${pure}  ${pct(pure)}`);
if (worldOnly > 0) {
  console.log(
    `  -> ${worldOnly} assertions can pass because the scenario wrote the value it then checks.`,
  );
  console.log(
    '     Connect them to production state, or prove them by mutation (scripts/bdd-mutation-probe.mjs).',
  );
}
