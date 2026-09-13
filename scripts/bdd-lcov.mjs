#!/usr/bin/env node
/**
 * bdd-lcov — turns the Cucumber JSON report into an LCOV file.
 *
 * Why this exists as its own tool: the runner had a `--lcov` flag whose post-run
 * block was unreachable on a green run, so the coverage artifact was never written,
 * and CI called it with `|| true`, so nobody saw the failure either. A job that has
 * never produced an artifact looks exactly like a job that works.
 *
 * Reads reports/cucumber-report.json (written by `pnpm test:bdd`) and writes
 * reports/bdd-coverage/coverage.lcov. Exits 1 if no step matched a definition,
 * because an empty coverage file is worse than no coverage file.
 *
 * Usage: node scripts/bdd-lcov.mjs [--out <path>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = process.argv.includes('--report')
  ? resolve(process.argv[process.argv.indexOf('--report') + 1])
  : join(ROOT, 'reports', 'cucumber-report.json');
const OUT = process.argv.includes('--out')
  ? resolve(process.argv[process.argv.indexOf('--out') + 1])
  : join(ROOT, 'reports', 'bdd-coverage', 'coverage.lcov');

if (!existsSync(REPORT)) {
  console.error(`  ✖ falta el reporte: ${REPORT}`);
  console.error('    ejecuta pnpm test:bdd primero');
  process.exit(2);
}

// The report is a flat array of features in this repo's Cucumber version; the
// wrapped { features: [...] } shape and the scenarios/step.location names are from
// older ones. Both are accepted so the artifact is never silently empty.
const raw = JSON.parse(readFileSync(REPORT, 'utf8'));
const features = Array.isArray(raw) ? raw : (raw.features ?? []);

const files = new Map(); // file -> Map<line, hits>
let stepsSeen = 0;

for (const feature of features) {
  for (const scenario of feature.elements ?? feature.scenarios ?? []) {
    for (const step of scenario.steps ?? []) {
      if (step.result?.status !== 'passed') continue;
      stepsSeen++;
      const location = String(step.match?.location ?? step.location?.file ?? '').replace(
        /\\/g,
        '/',
      );
      const match = location.match(/specs\/(.+?)\.ts/);
      const line = Number(location.split(':')[1]) || step.location?.line;
      if (!match || !line) continue;
      const filePath = join(ROOT, 'specs', `${match[1]}.ts`);
      if (!files.has(filePath)) files.set(filePath, new Map());
      const lines = files.get(filePath);
      lines.set(line, (lines.get(line) ?? 0) + 1);
    }
  }
}

if (files.size === 0) {
  console.error('  ✖ ningún paso del reporte apunta a un archivo de step definitions.');
  console.error(`    features=${features.length} steps=${stepsSeen}`);
  console.error('    un LCOV vacío es peor que ninguno: parecería cobertura.');
  process.exit(1);
}

const parts = [];
let idx = 0;
let daLines = 0;
for (const [filePath, lines] of files) {
  idx++;
  parts.push('TSF:');
  parts.push(`TN:${idx}`);
  parts.push(`SF:${filePath}`);
  let maxLine = 0;
  let hit = 0;
  for (const [line, hits] of [...lines].sort((a, b) => a[0] - b[0])) {
    parts.push(`DA:${line},${hits}`);
    daLines++;
    maxLine = Math.max(maxLine, line);
    if (hits > 0) hit++;
  }
  parts.push(`NF:${maxLine}`);
  parts.push(`FNDA:${hit},${filePath}`);
  parts.push(`FN:${filePath}`);
  parts.push('end_of_record');
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${parts.join('\n')}\n`);

console.log(`  LCOV escrito: ${OUT}`);
console.log(`  archivos: ${files.size}   lineas DA: ${daLines}   features: ${features.length}`);
