#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
/**
 * bdd-mutation-probe — proves a BDD scenario is connected to production code.
 *
 * A green suite proves the step compared something. It does NOT prove the compared
 * value came from the code the scenario claims to test: 46% of the Then steps in
 * this repo read only fields the scenario itself wrote into the world.
 *
 * This tool answers the real question by breaking the production behaviour and
 * requiring the scenario to fail. A mutation that SURVIVES means the scenario is
 * not connected to that code, whatever its colour.
 *
 * Usage:
 *   node scripts/bdd-mutation-probe.mjs \
 *     --source apps/worker/src/auth/session-manager.ts \
 *     --find 'TTL_SECONDS = 900' \
 *     --replace 'TTL_SECONDS = 901' \
 *     [--label 'sesiones SIWE']
 *
 * Exit 0 = the mutation was KILLED (the suite went red: the scenario is connected)
 * Exit 1 = the mutation SURVIVED (the suite stayed green: the scenario is not)
 * Exit 2 = the mutation could not be applied (nothing was run)
 */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const source = arg('--source');
const find = arg('--find');
const replace = arg('--replace');
const label = arg('--label', source);

if (!source || !find || !replace) {
  console.error('  uso: --source <archivo> --find <texto> --replace <texto> [--label <nombre>]');
  process.exit(2);
}

const abs = resolve(ROOT, source);
if (!existsSync(abs)) {
  console.error(`  ✖ no existe: ${source}`);
  process.exit(2);
}

const original = readFileSync(abs, 'utf8');
if (!original.includes(find)) {
  console.error(`  ✖ el texto a mutar no aparece en ${source}: ${find}`);
  process.exit(2);
}

const backup = join(mkdtempSync(join(tmpdir(), 'bdd-probe-')), 'original.ts');
writeFileSync(backup, original);
writeFileSync(abs, original.replace(find, replace));
console.log(`  mutacion: ${source}`);
console.log(`    ${find}`);
console.log(`    -> ${replace}`);

let red = false;
let output = '';
try {
  output = execFileSync('pnpm', ['test:bdd'], { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
} catch (e) {
  red = true;
  output = `${e.stdout ?? ''}${e.stderr ?? ''}`;
} finally {
  // restore first, always, before reporting anything
  writeFileSync(abs, readFileSync(backup, 'utf8'));
}

const restored = readFileSync(abs, 'utf8') === original;
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const clean = output.split(/\r?\n/).map((l) => l.replace(ANSI, '').trim());
const failed = clean.filter((l) => /^\d+\) /.test(l)).slice(0, 8);
const counters = clean.filter((l) => /^\d+ scenarios \(/.test(l));
if (!failed.length && red) {
  const start = clean.findIndex((l) => /Failed scenarios:/i.test(l));
  if (start > -1) for (const l of clean.slice(start, start + 10)) if (l) failed.push(l);
}

console.log(`  archivo restaurado byte a byte: ${restored ? 'si' : 'NO — revisar'}`);
for (const c of counters) console.log(`  ${c}`);
console.log('');
if (red) {
  console.log(`  MUTANTE ELIMINADO — el escenario esta conectado a ${label}`);
  for (const f of failed) console.log(`    ${f}`);
  process.exit(0);
}
console.log(`  MUTANTE SOBREVIVIO — ningun escenario depende de ${label}`);
console.log('    El verde de esos escenarios no proviene de este codigo.');
process.exit(1);
