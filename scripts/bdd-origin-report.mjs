#!/usr/bin/env node
/**
 * bdd-origin-report — answers "is this Then connected to the code?" for EVERY step,
 * by following the value instead of trusting the step's own body.
 *
 * A Then that reads `this.state.saga.failed` looks disconnected. It is connected if
 * some step in the same scenario WRITES that field and that writer calls production
 * code (`worker.`, `testCapa1`, `vault.`, `sessionManager`, a mock client...). The
 * question is transitive, so this tool walks it:
 *
 *   Then reads field F
 *     -> which steps write F?
 *        -> do any of those touch production?  (connected)
 *        -> none of them do                    (orphan: the value is invented)
 *
 * Output: counts per verdict, the orphan list (the real finding), and --json for
 * machine consumption by the registry check.
 *
 * Usage: node scripts/bdd-origin-report.mjs [--json] [--orphans]
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// TypeScript 7 ships no compiler API (7.1 will). These scripts need one, so
// they use the compatibility package Microsoft publishes for this transition.
const ts = require('@typescript/typescript6');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STEP_DIR = join(ROOT, 'specs', 'step-definitions');
const KEYWORDS = new Set(['Given', 'When', 'Then', 'And', 'But']);
const ASSERT = /\bthrow\b|\bexpect\s*\(|\bassert[A-Za-z]*\s*\(|strictEqual|deepStrictEqual/;

// code that can only be the system talking: if a writer touches one of these, the
// value it wrote came from somewhere real.
const PRODUCTION = [
  'testCapa1',
  'worker.',
  'vault.',
  'sessionManager',
  'mockSaga',
  'mockVrfCallback',
  'mockClient',
  'getLogsByRange(',
  'getDuel(',
  'getBalance(',
  'getUsdcBalance(',
  'findMessage(',
  'getLastError(',
  'createDuel(',
  'resolve(',
  'queue.',
  'redis',
  'fetch(',
];

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

const steps = [];
for (const file of walk(STEP_DIR)) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const call = stmt.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) continue;
    if (!KEYWORDS.has(call.expression.text) || call.arguments.length < 2) continue;
    const fn = call.arguments[call.arguments.length - 1];
    if (!ts.isFunctionLike(fn)) continue;
    const body = text.slice(fn.getStart(sf), fn.end);
    const reads = new Set([...body.matchAll(/this\.state\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));
    const writes = new Set(
      [...body.matchAll(/this\.state\.([A-Za-z0-9_]+)\s*(?:\.[A-Za-z0-9_]+)?\s*=[^=]/g)].map(
        (m) => m[1],
      ),
    );
    steps.push({
      file: relative(ROOT, file).replace(/\\/g, '/'),
      keyword: call.expression.text,
      pattern: text
        .slice(call.arguments[0].getStart(sf), call.arguments[0].end)
        .replace(/\s+/g, ' '),
      line: text.slice(0, stmt.getStart(sf)).split('\n').length,
      body,
      reads,
      writes,
      asserts: ASSERT.test(body),
      production: PRODUCTION.filter((p) => body.includes(p)),
    });
  }
}

const writers = new Map(); // field -> steps that write it
for (const s of steps) {
  for (const f of s.writes) writers.set(f, [...(writers.get(f) ?? []), s]);
}

const verdicts = [];
for (const s of steps) {
  if (s.keyword !== 'Then' || !s.asserts) continue;
  const localFields = [...s.reads].filter((f) => !/^(worker|testCapa1|sessionManager)$/.test(f));
  if (s.production.length) {
    verdicts.push({ ...s, verdict: 'reads-production', via: s.production.slice(0, 2).join(',') });
    continue;
  }
  if (!localFields.length) {
    verdicts.push({ ...s, verdict: 'pure-logic', via: 'sin lecturas del world' });
    continue;
  }
  // transitive: who writes what this Then reads, and do they touch production?
  const chain = new Set();
  for (const f of localFields) {
    for (const w of writers.get(f) ?? []) {
      if (w.production.length)
        for (const p of w.production) chain.add(`${p} (${w.file.split('/').pop()})`);
    }
  }
  if (chain.size) {
    verdicts.push({
      ...s,
      verdict: 'reader-of-production',
      via: [...chain].slice(0, 2).join(' | '),
    });
  } else {
    const who = new Set();
    for (const f of localFields)
      for (const w of writers.get(f) ?? []) who.add(`${f} <- ${w.file.split('/').pop()}:${w.line}`);
    verdicts.push({
      ...s,
      verdict: 'orphan',
      via: [...who].slice(0, 3).join(' ; ') || 'sin escritor',
    });
  }
}

const by = {};
for (const v of verdicts) by[v.verdict] = (by[v.verdict] ?? 0) + 1;
const total = verdicts.length;

if (process.argv.includes('--json')) {
  console.log(
    JSON.stringify({ total, by, orphans: verdicts.filter((v) => v.verdict === 'orphan') }, null, 2),
  );
  process.exit(0);
}

// keys in the same `file::pattern` shape the deletion tools and the baselines use
if (process.argv.includes('--keys')) {
  for (const o of verdicts.filter((v) => v.verdict === 'orphan'))
    console.log(`${o.file}::${o.pattern}`);
  process.exit(0);
}

const pct = (n) => `${((n / Math.max(total, 1)) * 100).toFixed(1)}%`;
console.log(`  Then que afirman: ${total}`);
console.log(
  `    lee produccion directa                ${String(by['reads-production'] ?? 0).padStart(4)}  ${pct(by['reads-production'] ?? 0)}`,
);
console.log(
  `    lee un campo que produccion escribio  ${String(by['reader-of-production'] ?? 0).padStart(4)}  ${pct(by['reader-of-production'] ?? 0)}`,
);
console.log(
  `    logica pura (sin lecturas del world)  ${String(by['pure-logic'] ?? 0).padStart(4)}  ${pct(by['pure-logic'] ?? 0)}`,
);
console.log(
  `    HUERFANO: nadie escribe lo que lee    ${String(by.orphan ?? 0).padStart(4)}  ${pct(by.orphan ?? 0)}`,
);
console.log('');
const orphans = verdicts.filter((v) => v.verdict === 'orphan');

// --authorities: what the pure-logic Then steps actually compare against. These
// steps read no world field, so the only thing keeping them honest is the function
// they call: a contract mirror, a fee splitter, a window calculator. Listing them
// is how the mutation manifest gets a declared entry per authority instead of one
// per step.
if (process.argv.includes('--authorities')) {
  const BUILTINS =
    /^(this|console|String|Number|BigInt|Array|Object|JSON|Math|parseInt|parseFloat|Boolean|Date|Promise|Set|Map|require|expect|assert|Error|if|for|while|switch|catch|function|return|typeof|await|new|find|filter|map|some|every|includes|join|split|slice|replace|push|toString|call|apply|bind|keys|values|length|test|match)$/;
  const authorities = new Map();
  for (const v of verdicts.filter((x) => x.verdict === 'pure-logic')) {
    for (const m of v.body.matchAll(/\b([a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*)\s*\(/g)) {
      const name = m[1];
      const last = name.split('.').pop() ?? name;
      if (BUILTINS.test(last)) continue;
      const key = `${v.file.replace('specs/step-definitions/', '').split('/')[0]}  ${name}`;
      authorities.set(key, (authorities.get(key) ?? 0) + 1);
    }
  }
  const rows = [...authorities.entries()].sort((a, b) => b[1] - a[1]);
  console.log(
    `  autoridades distintas llamadas por los ${verdicts.filter((x) => x.verdict === 'pure-logic').length} Then de logica pura: ${rows.length}`,
  );
  for (const [key, n] of rows.slice(0, 30)) console.log(`    ${String(n).padStart(3)}  ${key}`);
  process.exit(0);
}

// second gate dimension: an asserting Then whose compared value has no production
// writer is a closed loop with the test itself. Zero tolerated; this exits 1.
if (process.argv.includes('--fail-on-orphan') && orphans.length) {
  console.log(`\n  ✖ ${orphans.length} Then comparan un valor que produccion no escribio.`);
  console.log(
    '    Conectar a produccion, borrar, o probar por mutacion (scripts/bdd-mutation-suite.mjs).',
  );
  process.exit(1);
}

if (orphans.length) {
  console.log('  HUERFANOS (el hallazgo: el valor que comparan lo invento un paso, o nadie):');
  for (const o of orphans)
    console.log(
      `    ${String(o.line).padStart(4)} ${o.pattern.slice(0, 52).padEnd(54)} ${o.via.slice(0, 46)}  ${o.file.replace('specs/step-definitions/', '')}`,
    );
}
