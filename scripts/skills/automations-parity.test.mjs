/**
 * The ten update-skills automations are a deliberate copy-paste: each one covers a
 * single skill group and must stand alone when it runs, so duplicating the procedure
 * is the design, not an accident. That only works while the copies stay copies — the
 * moment one file gains a paragraph the others do not have, the groups silently
 * receive different instructions.
 *
 * The invariant this pins: every differing line must be a line that names the group.
 * Anything else is drift.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const AUTOMATIONS_DIR = path.join(REPO_ROOT, '.pi', 'automations');

const automationFiles = () =>
  fs
    .readdirSync(AUTOMATIONS_DIR)
    .filter((f) => f.startsWith('update-skills-') && f.endsWith('.md'))
    .sort();

const groupOf = (file) => file.replace(/^update-skills-/, '').replace(/\.md$/, '');
const readLines = (file) => fs.readFileSync(path.join(AUTOMATIONS_DIR, file), 'utf8').split('\n');

describe('update-skills automations stay copies of each other', () => {
  test('there is one automation per group, and the ten groups are covered', () => {
    assert.deepEqual(automationFiles(), [
      'update-skills-backend.md',
      'update-skills-blockchain.md',
      'update-skills-design.md',
      'update-skills-devops.md',
      'update-skills-frontend.md',
      'update-skills-games.md',
      'update-skills-patterns.md',
      'update-skills-security.md',
      'update-skills-testing.md',
      'update-skills-web3.md',
    ]);
  });

  test('every automation differs from the reference only on lines that name its group', () => {
    const [reference, ...others] = automationFiles();
    const referenceGroup = groupOf(reference);
    const referenceLines = readLines(reference);

    for (const file of others) {
      const group = groupOf(file);
      const lines = readLines(file);

      assert.equal(
        lines.length,
        referenceLines.length,
        `${file} has ${lines.length} lines, ${reference} has ${referenceLines.length}: ` +
          'structural divergence — a paragraph was added to one copy only',
      );

      for (let i = 0; i < lines.length; i++) {
        if (lines[i] === referenceLines[i]) continue;
        assert.ok(
          lines[i].includes(group) && referenceLines[i].includes(referenceGroup),
          `${file}:${i + 1} differs and does not name the group, so the copies drifted:\n` +
            `  ${JSON.stringify(lines[i].slice(0, 120))}\n` +
            `  vs ${JSON.stringify(referenceLines[i].slice(0, 120))}`,
        );
      }
    }
  });

  test('the procedure the copies share is the current one', () => {
    // A guard on the substance, not the shape: if the five axes are replaced again,
    // this fails and forces the reviewer to look at all ten files at once.
    const text = fs.readFileSync(path.join(AUTOMATIONS_DIR, automationFiles()[0]), 'utf8');
    for (const marker of [
      '## Los cinco ejes de drift',
      '## Criterio de adopcion (2026)',
      'Autocritica antes de reportar',
      'pnpm validate:skills',
      // 5b fixed report structure (R4-K skills review 2026-11-30): removing
      // the block from one or all copies must fail CI, not drift silently.
      // The delimiter row and the section headers pin the shape itself, not
      // just a phrase that also appears in prose.
      '5b. Estructura FIJA del reporte',
      '|-------|----|------|-------|-------|-----|----------|--------|',
      '## Resumen por skill',
      '## Hallazgos abiertos',
      '## Traspasado desde el run anterior',
      '## Reglas STALE nuevas',
    ])
      assert.ok(text.includes(marker), `the shared procedure lost "${marker}"`);
  });
});
