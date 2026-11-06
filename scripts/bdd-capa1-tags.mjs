#!/usr/bin/env node
/**
 * bdd-capa1-tags — makes `@capa1` mean something, using the run report as the source.
 *
 * `testCapa1` is the handle to production state. Many step definitions require it:
 * they call `requireCapa1`, which throws when production is absent. Nothing declared
 * that requirement, so a scenario could depend on production and say nothing.
 *
 * No regex guessing: the Cucumber JSON report says exactly which definition ran for
 * each step (`match.location`), and which tags the scenario already carries. A
 * scenario needs `@capa1` if any step it executed lives in a definition that calls
 * requireCapa1.
 *
 * Prerequisites: a current reports/cucumber-report.json (pnpm test:bdd writes it).
 *
 * Usage:
 *   node scripts/bdd-capa1-tags.mjs            # check, exit 1 if something is undeclared
 *   node scripts/bdd-capa1-tags.mjs --apply    # insert the missing @capa1 tags
 */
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
const REPORT = join(ROOT, 'reports', 'cucumber-report.json');
const TAG = '@capa1';
const apply = process.argv.includes('--apply');

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

// ── definitions that require production: file -> set of lines ─────────────
const requiresProduction = new Map();
for (const file of walk(STEP_DIR).filter((f) => f.endsWith('.ts'))) {
  const text = readFileSync(file, 'utf8');
  if (!text.includes('requireCapa1')) continue;
  // the compiler gives the exact span of each registration, so the start line is exact
  const lines = new Set();
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  for (const stmt of sf.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const call = stmt.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) continue;
    if (call.arguments.length < 2) continue;
    const body = text.slice(
      call.arguments[call.arguments.length - 1].getStart(sf),
      call.arguments[call.arguments.length - 1].end,
    );
    if (!body.includes('requireCapa1')) continue;
    lines.add(text.slice(0, stmt.getStart(sf)).split('\n').length);
  }
  if (lines.size) requiresProduction.set(relative(ROOT, file).replace(/\\/g, '/'), lines);
}

if (!existsSync(REPORT)) {
  console.error('  ✖ falta reports/cucumber-report.json — ejecuta pnpm test:bdd primero');
  process.exit(2);
}
const report = JSON.parse(readFileSync(REPORT, 'utf8'));
// flat array in this repo's Cucumber version; wrapped shape accepted for older ones
const reportFeatures = Array.isArray(report) ? report : (report.features ?? []);

// ── scenarios that ran a production-requiring definition ──────────────────
const needs = [];
for (const feature of reportFeatures) {
  const uri = (feature.uri ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  for (const el of feature.elements ?? []) {
    let uses = false;
    for (const step of el.steps ?? []) {
      const loc = step.match?.location;
      if (typeof loc !== 'string') continue;
      const [file] = loc.split(':');
      const line = Number(loc.split(':')[1]);
      const norm = file.replace(/\\/g, '/');
      const set = requiresProduction.get(norm) ?? requiresProduction.get(`specs/${norm}`);
      if (set?.has(line)) {
        uses = true;
        break;
      }
    }
    if (!uses) continue;
    const tags = (el.tags ?? []).map((t) => (typeof t === 'string' ? t : t.name));
    needs.push({
      feature: uri,
      line: el.line,
      name: (el.name ?? '').slice(0, 64),
      tagged: tags.includes(TAG),
    });
  }
}

const undeclared = needs.filter((n) => !n.tagged);
console.log(
  `  definiciones que exigen produccion: ${[...requiresProduction.values()].reduce((a, s) => a + s.size, 0)}`,
);
console.log(`  escenarios que las ejecutan: ${needs.length}`);
console.log(`    ya declaran ${TAG}: ${needs.length - undeclared.length}`);
console.log(`    sin declararlo: ${undeclared.length}`);

if (!apply) {
  for (const u of undeclared.slice(0, 15)) console.log(`    ${u.feature}:${u.line}  ${u.name}`);
  if (undeclared.length > 15) console.log(`    ... y ${undeclared.length - 15} mas`);
  if (undeclared.length) {
    console.log(`\n  ✖ un escenario que exige produccion debe declararlo con ${TAG}.`);
    console.log('    Ejecuta con --apply.');
    process.exit(1);
  }
  console.log('\n  OK — toda dependencia de produccion esta declarada.');
  process.exit(0);
}

// ── insert the tag, from the bottom up so line numbers stay valid ─────────
const byFeature = new Map();
for (const u of undeclared) byFeature.set(u.feature, [...(byFeature.get(u.feature) ?? []), u.line]);
let inserted = 0;
for (const [feature, lines] of byFeature) {
  const path = join(ROOT, feature);
  const text = readFileSync(path, 'utf8');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const rows = text.split(/\r?\n/);
  for (const line of [...lines].sort((a, b) => b - a)) {
    const idx = line - 1;
    const indent = (rows[idx].match(/^\s*/) ?? [''])[0];
    if (rows.slice(Math.max(0, idx - 1), idx).some((l) => l.includes(TAG))) continue;
    rows.splice(idx, 0, `${indent}${TAG}`);
    inserted++;
  }
  writeFileSync(path, rows.join(eol));
}
console.log(`\n  tags insertados: ${inserted}`);
console.log('  vuelve a ejecutar sin --apply para confirmar.');
