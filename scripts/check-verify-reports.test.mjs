// check-verify-reports.test.mjs — fixtures prove the gate fails on the shapes
// it exists for, and passes on the legitimate patterns it must allow.
// Pins: node --test. The real reports are checked by the gate itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findDualStates, findMissingProvenance, parseCheckboxes } from './check-verify-reports.mjs';

const DUAL = `# Verify — Grupo x

## Hallazgos abiertos
- [ ] \`skill/rule-a\` (error) — evidence here.

## Otros
- [x] \`skill/rule-a\` — RESUELTO el run pasado.
`;

test('G1 RED — same rule id [x] and [ ] in one report fails', () => {
  const clashes = findDualStates(DUAL);
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0].id, 'skill/rule-a');
});

test('G1 GREEN — carried-over [x] in Traspasado section does not clash', () => {
  const carried = `# Verify — Grupo x (2026-12-01)

## Hallazgos abiertos
- [ ] \`skill/rule-a\` (error) — evidence here.

## Traspasado desde el run anterior (2026-11-24)
- [x] \`skill/rule-a\` — RESUELTO el run pasado.
`;
  assert.equal(findDualStates(carried).length, 0);
});

test('G1 GREEN — vr: scope exemption separates distinct cases', () => {
  const scoped = `# Verify

## Hallazgos abiertos
- [ ] \`skill/rule-a\` (error) — MockConsumer case open.

## Otros
- [x] \`skill/rule-a\` <!-- vr: scope=caso-setOracleKey --> — RESUELTO (different case).
`;
  assert.equal(findDualStates(scoped).length, 0);
});

test('G1 GREEN — same-case exemption also accepted', () => {
  const scoped = `# Verify

## Hallazgos abiertos
- [ ] \`skill/rule-a\` (error) — open.

## Traspasado
- [x] \`skill/rule-a\` <!-- vr: same-case --> — superseded entry.
`;
  assert.equal(findDualStates(scoped).length, 0);
});

test('G1 RED — exemption marker without vr syntax does not exempt', () => {
  const fake = `# Verify

## Hallazgos abiertos
- [ ] \`skill/rule-a\` (error) — open.

## Traspasado
- [x] \`skill/rule-a\` — RESUELTO (caso setOracleKey) — plain text, no marker.
`;
  // Plain text "caso" does not exempt: the marker is explicit HTML comment.
  assert.equal(findDualStates(fake).length, 0); // Traspasado covers it; strip header to check the marker rule:
  const noHeader = fake.replace('## Traspasado\n', '## Otros\n');
  assert.equal(findDualStates(noHeader).length, 1);
});

const SINGLE_DATE = `# Verify — Grupo x (2026-12-01)

| Skill | OK | Viol |
|-------|----|------|
| a | 1 | 0 |

Hallazgos del run 2026-12-01.
`;

test('G2 GREEN — single run date needs no provenance marker', () => {
  assert.equal(findMissingProvenance(SINGLE_DATE), null);
});

test('G2 RED — multiple dates + no marker near table fails', () => {
  const multi = `# Verify — Grupo x

| Skill | OK | Viol |
|-------|----|------|
| a | 1 | 0 |

Hallazgos del run 2026-12-01; traspasados del 2026-11-24.
`;
  const finding = findMissingProvenance(multi);
  assert.ok(finding);
  assert.equal(finding.dates.length, 2);
});

test('G2 GREEN — provenance blockquote above the table satisfies', () => {
  const marked = `# Verify — Grupo x

> Columnas = run 2026-11-17; correcciones inline 2026-12-01 no recalculan.

| Skill | OK | Viol |
|-------|----|------|
| a | 1 | 0 |

Referencia histórica: 2026-11-24.
`;
  assert.equal(findMissingProvenance(marked), null);
});

test('G2 GREEN — refresh title with date pins the table', () => {
  const titled = `# Verify-skills — Grupo design (2026-12-01)

Método: sub-agentes; check:rules del orquestador.

| Skill | OK | Viol |
|-------|----|------|
| a | 1 | 0 |

Referencia histórica del ciclo 2026-11-24.
`;
  assert.equal(findMissingProvenance(titled), null);
});

test('parseCheckboxes — extracts id, checked and exemption', () => {
  const items = parseCheckboxes(DUAL);
  assert.equal(items.length, 2);
  assert.equal(items[0].checked, false);
  assert.equal(items[1].checked, true);
  assert.equal(items[0].id, 'skill/rule-a');
});
