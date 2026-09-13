#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
/**
 * bdd-mutation-suite — replays every mutation that has been shown to matter.
 *
 * The assertion gate proves a Then compares something. This proves the compared
 * value comes from production code: each entry breaks one real rule and the suite
 * must go red. An entry that survives means the scenario family it names is no
 * longer connected to that code, which is a regression in the tests, not in the app.
 *
 * Usage:
 *   node scripts/bdd-mutation-suite.mjs [--limit N] [--only <substring>]
 *
 * Exit 0 = every mutation was killed (the suite caught all of them)
 * Exit 1 = at least one survived (a scenario family lost its connection)
 *
 * Slow by nature: each entry runs the full suite. Run it before a release or on a
 * schedule, not on every push.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'specs', 'bdd-mutation-suite.json');

if (!existsSync(MANIFEST)) {
  console.error(`  ✖ falta el manifiesto: ${MANIFEST}`);
  process.exit(1);
}

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
};
const limit = arg('--limit') ? Number(arg('--limit')) : Infinity;
const only = arg('--only');

const { mutations } = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const selected = mutations
  .filter((m) => !only || `${m.label} ${m.source}`.includes(only))
  .slice(0, limit);

if (!selected.length) {
  console.error('  ✖ ninguna mutacion seleccionada');
  process.exit(1);
}

console.log(`  mutaciones a reproducir: ${selected.length}\n`);

const results = [];
for (const [i, m] of selected.entries()) {
  console.log(`  [${i + 1}/${selected.length}] ${m.label}`);
  let killed;
  try {
    execFileSync(
      'node',
      [
        join(ROOT, 'scripts', 'bdd-mutation-probe.mjs'),
        '--source',
        m.source,
        '--find',
        m.find,
        '--replace',
        m.replace,
        '--label',
        m.label,
      ],
      { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' },
    );
    killed = true;
  } catch (e) {
    killed = e.status === 0;
    if (e.status === 2) {
      console.log(`    ✖ la mutacion ya no se puede aplicar: ${m.source}`);
      results.push({ ...m, verdict: 'INAplicable' });
      continue;
    }
  }
  console.log(`    ${killed ? 'ELIMINADO' : 'SOBREVIVIO'}`);
  results.push({ ...m, verdict: killed ? 'killed' : 'survived' });
}

const killed = results.filter((r) => r.verdict === 'killed').length;
const survived = results.filter((r) => r.verdict === 'survived');
const broken = results.filter((r) => r.verdict === 'INAplicable');
const byKind = {};
for (const r of results) {
  const k = r.kind ?? 'production';
  byKind[k] = byKind[k] ?? { killed: 0, total: 0 };
  byKind[k].total++;
  if (r.verdict === 'killed') byKind[k].killed++;
}
console.log(`\n  eliminados: ${killed}/${results.length}`);
for (const [kind, v] of Object.entries(byKind)) {
  const what =
    kind === 'production'
      ? 'el escenario esta conectado al sistema que corre'
      : 'el Then compara contra una regla real, no contra una constante';
  console.log(`    ${kind.padEnd(10)} ${v.killed}/${v.total}  (${what})`);
}
for (const s of survived) console.log(`  ✖ SOBREVIVIO: ${s.label}  (${s.source})`);
for (const b of broken) console.log(`  ✖ INAPLICABLE: ${b.label}  (${b.source})`);

if (survived.length || broken.length) {
  console.log('\n  Una mutacion que sobrevive significa que ningun escenario depende de esa');
  console.log('  regla: la familia nombrada perdio su conexion con el codigo.');
  process.exit(1);
}
console.log('\n  Todas las mutaciones fueron eliminadas: el suite esta conectado a produccion.');
