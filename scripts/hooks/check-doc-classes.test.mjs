/**
 * Tests for scripts/hooks/check-doc-classes.mjs — documentation taxonomy gate.
 *
 * The gate's externally observable behaviour is "this commit is blocked" or "it
 * is not". Nothing about a gate that runs on every commit which stages
 * documentation is proved by the file existing: a regression would be silent
 * until it either blocked a developer for no reason, or let a broken document
 * through. These tests exercise every branch of the pure functions the CLI uses.
 *
 * Las comprobaciones de clasificacion corren sin disco ni git: git se inyecta
 * como funcion y el arbol de documentos es un array de {rel, text}. Excepcion
 * deliberada: la seccion 11 ejecuta git real en un directorio temporal, porque lo
 * que hay que probar es el FORMATO que git emite, no lo que yo creo que emite.
 *
 * Run via:
 *   node --test scripts/hooks/check-doc-classes.test.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  CLASSES,
  checkClassMap,
  checkConstitutionClasses,
  checkDocumentClasses,
  checkIndexCoverage,
  checkIndexDates,
  checkMaintainedVersions,
  classFromPath,
  classifyIndexedDate,
  daysBetween,
  declaredClassOf,
  declaredVersionOf,
  headerText,
  normaliseDate,
  PATH_CLASS_RULES,
  parseIndexRows,
  parsePendingPaths,
} from './check-doc-classes.mjs';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Fila de indice en el formato mayoritario: enlace primero, etiqueta despues. */
function row(rel, cls, date = '2026-10-26', desc = 'cosa') {
  return `| [${rel}](${rel}) | **${cls}** — ${desc} | ${date} |`;
}

/** Fila en el formato B de las tablas uniformes: etiqueta antes del enlace. */
function rowB(rel, cls, area = 'contracts/vault', date = '2026-10-26') {
  return `| **${cls}** — [${rel}](${rel}) | ${area} | ${date} |`;
}

/** Documento con cabecera de clase y, si se pide, de version. */
function doc(rel, cls, { version = null, before = '' } = {}) {
  const bits = [];
  if (cls) bits.push(`**Clase: ${cls} (${cls})**`);
  if (version) bits.push(`Versión **${version}**`);
  const header = bits.length ? `> ${bits.join(' · ')}` : '> Sin metadatos de clase.';
  return { rel, text: `# ${rel}\n\n${before}${header}\n\n## Seccion\nCuerpo.` };
}

/** gitDateFor de mentira: devuelve la fecha del mapa, o null si no esta. */
function fakeGit(dates, { fail = false } = {}) {
  return (relPath) => {
    if (fail) return { error: 'git log fallo' };
    return { date: dates[relPath] ?? null };
  };
}

/* ------------------------------------------------------------------ */
/*  1 — Parsing de cabecera                                           */
/* ------------------------------------------------------------------ */

test('declaredClassOf — lee la clase de la cabecera', () => {
  assert.equal(declaredClassOf('> **Clase: N** · Versión **1.0**'), 'N');
  assert.equal(declaredClassOf('> **Clase F** · Versión **1.0**'), 'F');
  assert.equal(declaredClassOf('> **Clase: X (registro)**'), 'X');
  assert.equal(declaredClassOf('> **Clase T**'), 'T');
});

test('declaredClassOf — null cuando no hay clase', () => {
  assert.equal(declaredClassOf('# Doc\n\nSin clase.'), null);
});

test('declaredVersionOf — lee la version con "o" o con "ó"', () => {
  assert.equal(declaredVersionOf('> **Clase: N** · Versión **2.1**'), '2.1');
  assert.equal(declaredVersionOf('> **Clase: N** · Version **3.0**'), '3.0');
  assert.equal(declaredVersionOf('> **Clase: N**'), null);
});

test('headerText — corta en el primer "## " y tolera preambulo largo', () => {
  const long = ['# Doc', ...Array(20).fill('> preambulo'), '## Seccion', 'cuerpo'].join('\n');
  const header = headerText(long);
  assert.ok(header.includes('preambulo'), 'el preambulo sigue en la cabecera');
  assert.ok(!header.includes('cuerpo'), 'el cuerpo queda fuera');
  assert.equal(declaredClassOf(`> **Clase: N**\n${long}`), 'N');
});

test('headerText — sin "## " usa el tope de 40 lineas', () => {
  const many = Array(80).fill('linea').join('\n');
  assert.equal(headerText(many).split('\n').length, 40);
});

/* ------------------------------------------------------------------ */
/*  2 — La clase derivada de la ruta                                  */
/* ------------------------------------------------------------------ */

test('classFromPath — las carpetas uniformes imponen su clase', () => {
  assert.equal(classFromPath('adr/0029-no-draws.md'), 'D');
  assert.equal(classFromPath('constitutions/VAULT-CONSTITUTION.md'), 'N');
  assert.equal(classFromPath('templates/adr.md'), 'T');
});

test('classFromPath — null donde la ruta no determina nada', () => {
  // Estos son los sitios heterogeneos: un runbook puede ser norma y una raiz
  // puede ser ficha o registro. Aqui la clase se declara.
  assert.equal(classFromPath('product/VISION.md'), null);
  assert.equal(classFromPath('runbooks/ci-runners.md'), null);
  assert.equal(classFromPath('security/threat-model.md'), null);
  assert.equal(classFromPath('compliance.md'), null);
});

test('PATH_CLASS_RULES — toda regla apunta a una clase existente', () => {
  for (const rule of PATH_CLASS_RULES) {
    assert.ok(CLASSES.has(rule.class), `regla ${rule.prefix} -> ${rule.class} no es una clase`);
  }
});

test('CLASSES — seis clases: N/F/R mantenidas, D/X retenidas, T molde', () => {
  assert.deepEqual(
    [...CLASSES.keys()].sort(),
    ['D', 'F', 'N', 'R', 'T', 'X'],
    'el conjunto de clases es el contrato de la taxonomia',
  );
});

/* ------------------------------------------------------------------ */
/*  3 — checkDocumentClasses: la regla general                        */
/* ------------------------------------------------------------------ */

test('checkDocumentClasses — documento declarado en cabecera, indice de acuerdo', () => {
  const problems = checkDocumentClasses([doc('product/X.md', 'N')], [row('product/X.md', 'N')]);
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — un ADR NO necesita cabecera: su ruta es la clase', () => {
  // Esta es la prueba de la decision de diseno: 45 ficheros no llevan cabecera
  // porque su carpeta ya dice todo. Si el gate exigiera la cabecera aqui, wouldria
  // 45 campos que no pueden desincronizarse de nada.
  const problems = checkDocumentClasses(
    [{ rel: 'adr/0001-x.md', text: '# Decisión\n\nTexto.' }],
    [row('adr/0001-x.md', 'D')],
  );
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — constitucion y plantilla tampoco necesitan cabecera', () => {
  const problems = checkDocumentClasses(
    [
      { rel: 'constitutions/VAULT-CONSTITUTION.md', text: '# Constitucion\n\nTexto.' },
      { rel: 'templates/adr.md', text: '# Plantilla\n\nTexto.' },
    ],
    [rowB('constitutions/VAULT-CONSTITUTION.md', 'N'), row('templates/adr.md', 'T')],
  );
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — sin cabecera y sin regla de ruta: BLOQUEA', () => {
  // El caso del documento nuevo: nace sin clase y nadie sabe como leerlo.
  const problems = checkDocumentClasses(
    [{ rel: 'runbooks/nuevo.md', text: '# Nuevo\n\nTexto.' }],
    ['| [runbooks/nuevo.md](runbooks/nuevo.md) | cosa | 2026-10-26 |'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no declara clase en la cabecera y su carpeta no impone ninguna/);
});

test('checkDocumentClasses — letra de clase inexistente: BLOQUEA', () => {
  const problems = checkDocumentClasses([doc('product/X.md', 'Q')], [row('product/X.md', 'Q')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /clase "Q", que no existe/);
});

test('checkDocumentClasses — la cabecera contradice a la ruta: BLOQUEA', () => {
  // Un ADR que se proclama recetario miente o esta en la carpeta equivocada.
  const problems = checkDocumentClasses([doc('adr/0001-x.md', 'R')], [row('adr/0001-x.md', 'R')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /la cabecera dice clase R pero su ruta impone D/);
});

test('checkDocumentClasses — el documento no tiene fila en el indice', () => {
  const problems = checkDocumentClasses([doc('product/X.md', 'N')], []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no tiene fila en el indice/);
});

test('checkDocumentClasses — la fila existe pero sin etiqueta de clase', () => {
  const problems = checkDocumentClasses(
    [doc('product/X.md', 'N')],
    ['| [product/X.md](product/X.md) | descripcion | 2026-10-26 |'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no lleva etiqueta de clase/);
});

test('checkDocumentClasses — etiqueta del indice distinta de la clase efectiva', () => {
  const problems = checkDocumentClasses([doc('product/X.md', 'N')], [row('product/X.md', 'F')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /la clase efectiva es N pero el indice dice F/);
});

test('checkDocumentClasses — formato B de fila (etiqueta antes del enlace) se reconoce', () => {
  // Las tablas uniformes del indice escriben "| **N** — [x](x) |". Si el gate
  // solo entendiera el otro formato, 17 constituciones parecerian sin etiqueta.
  const problems = checkDocumentClasses(
    [{ rel: 'constitutions/C.md', text: '# C\n\nTexto.' }],
    [rowB('constitutions/C.md', 'N')],
  );
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — formato B con etiqueta equivocada: BLOQUEA', () => {
  const problems = checkDocumentClasses(
    [{ rel: 'constitutions/C.md', text: '# C\n\nTexto.' }],
    [rowB('constitutions/C.md', 'F')],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /la clase efectiva es N pero el indice dice F/);
});

test('checkDocumentClasses — el propio indice esta exento', () => {
  const problems = checkDocumentClasses([{ rel: 'README.md', text: '# Indice\n\nTexto.' }], []);
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — X y T son clases aceptadas en cabecera', () => {
  const problems = checkDocumentClasses(
    [doc('runbooks/wsl-setup.md', 'X'), doc('runbooks/postmortem-template.md', 'T')],
    [row('runbooks/wsl-setup.md', 'X'), row('runbooks/postmortem-template.md', 'T')],
  );
  assert.deepEqual(problems, []);
});

test('checkDocumentClasses — una fila del mapa de clases no cuenta como fila del documento', () => {
  // El mapa tiene links (product/X.md) pero no es la entrada del documento.
  const problems = checkDocumentClasses(
    [doc('product/X.md', 'N')],
    ['| **N — Norma** | [`X`](product/X.md) |'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no tiene fila en el indice/);
});

/* ------------------------------------------------------------------ */
/*  4 — checkMaintainedVersions                                       */
/* ------------------------------------------------------------------ */

test('checkMaintainedVersions — producto sin version: BLOQUEA', () => {
  const problems = checkMaintainedVersions([doc('product/X.md', 'N')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no declara version/);
});

test('checkMaintainedVersions — producto con version: sin problemas', () => {
  const problems = checkMaintainedVersions([doc('product/X.md', 'N', { version: '2.1' })]);
  assert.deepEqual(problems, []);
});

test('checkMaintainedVersions — fuera del alcance declarado no se exige', () => {
  // Un runbook clase R sin version no es un defecto: su actualidad la garantiza
  // la fecha del indice, que comprueba una maquina. Exigir version aqui seria
  // un segundo mecanismo de actualidad que nadie mantiene.
  const problems = checkMaintainedVersions([doc('runbooks/x.md', 'R')]);
  assert.deepEqual(problems, []);
});

test('checkMaintainedVersions — clases retenidas (D/X) y molde (T) nunca exigen version', () => {
  const problems = checkMaintainedVersions([
    doc('product/a.md', 'D'),
    doc('product/b.md', 'X'),
    doc('product/c.md', 'T'),
    doc('product/d.md', 'F', { version: '1.0' }),
  ]);
  assert.deepEqual(problems, [], 'solo N/F/R dentro del alcance piden version');
});

/* ------------------------------------------------------------------ */
/*  5 — checkConstitutionClasses                                      */
/* ------------------------------------------------------------------ */

test('checkConstitutionClasses — constitucion marcada como N: sin problemas', () => {
  assert.deepEqual(checkConstitutionClasses(['C.md'], [rowB('constitutions/C.md', 'N')]), []);
});

test('checkConstitutionClasses — constitucion que no es N', () => {
  const problems = checkConstitutionClasses(['C.md'], [rowB('constitutions/C.md', 'F')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /debe ser clase N/);
});

test('checkConstitutionClasses — constitucion ausente del indice', () => {
  const problems = checkConstitutionClasses(['C.md'], []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no aparece en el indice/);
});

/* ------------------------------------------------------------------ */
/*  6 — checkClassMap                                                 */
/* ------------------------------------------------------------------ */

test('checkClassMap — el documento esta en el mapa: sin problemas', () => {
  const problems = checkClassMap(
    ['A.md'],
    ['| **N — Norma** | [`A`](product/A.md) |', row('product/A.md', 'N')],
  );
  assert.deepEqual(problems, []);
});

test('checkClassMap — una clase nueva (X) tambien vale como fila de mapa', () => {
  const problems = checkClassMap(
    ['A.md'],
    ['| **X — Registro** | [`A`](product/A.md) |', row('product/A.md', 'X')],
  );
  assert.deepEqual(problems, []);
});

test('checkClassMap — el documento falta en el mapa', () => {
  const problems = checkClassMap(['A.md'], [row('product/A.md', 'N')]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no aparece en el mapa de clases/);
});

/* ------------------------------------------------------------------ */
/*  7 — checkIndexDates: la comprobacion central                      */
/* ------------------------------------------------------------------ */

test('checkIndexDates — indice al dia: sin problemas', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-26')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — indice ATRASADO: se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-01')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /25 dias atras/);
});

test('checkIndexDates — el indice PUEDE ser posterior al commit (revisaste despues)', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-27')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — un dia de diferencia se tolera', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-25')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, [], 'un dia de desfase no se reporta');
});

test('checkIndexDates — dos dias de retraso SI se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-24')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
});

test('checkIndexDates — los ADR quedan fuera de la comprobacion', () => {
  // Su columna es la fecha de la DECISION, inmutable, no la del ultimo cambio.
  const { problems } = checkIndexDates({
    indexLines: ['| [adr/001-x.md](adr/001-x.md) | **D** — decisión | 2026-08-01 |'],
    gitDateFor: fakeGit({ 'docs/adr/001-x.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — un registro (X) SÍ se comprueba: tocarlo debe gritar', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('dead-code-backlog.md', 'X', '2026-10-04')],
    gitDateFor: fakeGit({ 'docs/dead-code-backlog.md': '2026-10-27' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1, 'un registro editado sin actualizar el indice se detecta');
});

test('checkIndexDates — un fallo de git BLOQUEA, no se salta', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N')],
    gitDateFor: fakeGit({}, { fail: true }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /git log fallo/);
});

test('checkIndexDates — documento sin commit y sin cambios pendientes: se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N')],
    gitDateFor: fakeGit({}),
    pendingPaths: new Set(),
    fallbackDateFor: () => '2026-10-26',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no tiene commit/);
});

test('checkIndexDates — documento sin commit pero pendiente: usa la fecha de creacion', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-26')],
    gitDateFor: fakeGit({}),
    pendingPaths: new Set(['docs/product/A.md']),
    fallbackDateFor: () => '2026-10-26',
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — una fila cuyo enlace no es .md se ignora', () => {
  const { problems } = checkIndexDates({
    indexLines: ['| [diagrams/x.html](diagrams/x.html) | Diagrama | 2026-08-01 |'],
    gitDateFor: fakeGit({ 'docs/diagrams/x.html': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — el marcador "(partial)" no cuenta como fecha invalida', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('constitutions/C.md', 'N', '2026-10-26 (partial)')],
    gitDateFor: fakeGit({ 'docs/constitutions/C.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — formato B (tabla uniforme) TAMBIEN se comprueba', () => {
  // R3-date-skip-format-b: las 17 filas de constitucion usan el formato
  // "| **N** — [x](x) | area | fecha |". Antes el bucle solo miraba lineas que
  // empiezan por "| [", asi que esa tabla entera se saltaba en silencio mientras
  // el resumen decia que todas las filas con fecha habian sido comprobadas.
  const { problems } = checkIndexDates({
    indexLines: [rowB('constitutions/C.md', 'N', 'contracts/vault', '2025-01-01')],
    gitDateFor: fakeGit({ 'docs/constitutions/C.md': '2026-10-22' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1, 'una fila de constitucion obsoleta debe bloquear');
  assert.match(problems[0], /659 dias atras/);
});

test('checkIndexDates — formato B al dia: sin problemas (contraprueba)', () => {
  const { problems } = checkIndexDates({
    indexLines: [rowB('constitutions/C.md', 'N', 'contracts/vault', '2026-10-22')],
    gitDateFor: fakeGit({ 'docs/constitutions/C.md': '2026-10-22' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — formato B con "—" cuenta como sin verificar, no como error', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: [rowB('constitutions/C.md', 'N', 'contracts/vault', '—')],
    gitDateFor: fakeGit({ 'docs/constitutions/C.md': '2026-10-22' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(unverified, ['constitutions/C.md']);
});

test('parseIndexRows — los dos formatos son entrada; el mapa de clases no', () => {
  const rows = parseIndexRows([
    row('product/X.md', 'R', '2026-10-26'),
    rowB('constitutions/Y.md', 'N', 'contracts/vault', '2026-10-22'),
    '| **N — Norma** | [`X`](product/X.md) |',
    '| [diagrams/x.html](diagrams/x.html) | Diagrama | 2026-08-01 |',
  ]);
  assert.deepEqual(
    rows.map((r) => r.rel),
    ['product/X.md', 'constitutions/Y.md'],
    'el mapa de clases lleva el enlace en otra celda: no es una entrada',
  );
  assert.deepEqual(
    rows.map((r) => r.date),
    ['2026-10-26', '2026-10-22'],
  );
});

/* --- la fecha ilegible no puede saltarse en silencio --- */

test('checkIndexDates — una fecha con typo BLOQUEA (no se salta en silencio)', () => {
  // "2026/10/26" es legible para un humano y no es ISO. Antes, daysBetween
  // devolvia null, la condicion era falsa y la fila se saltaba sin avisar,
  // mientras el gate imprimia que habia verificado todas las filas.
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026/10/26')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no es una fecha ISO valida/);
});

test('checkIndexDates — una fecha ISO valida con el mismo dia no bloquea (contraprueba)', () => {
  // Sin esta, el test de arriba podria estar bloqueando por cualquier otra cosa.
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', '2026-10-26')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — texto arbitrario en la fecha BLOQUEA', () => {
  const { problems } = checkIndexDates({
    indexLines: [row('product/A.md', 'N', 'revisado ayer')],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no es una fecha ISO valida/);
});

test('checkIndexDates — "—" es un marcador de sin verificar, no un error', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: [row('runbooks/A.md', 'R', '—')],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, [], 'un marcador deliberado no bloquea');
  assert.deepEqual(unverified, ['runbooks/A.md'], 'pero SI se cuenta');
});

test('checkIndexDates — "— (sin prueba)" tambien es un marcador', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: [row('runbooks/A.md', 'R', '— (sin prueba)')],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(unverified, ['runbooks/A.md']);
});

test('checkIndexDates — una celda de fecha vacia es "sin verificar", no error', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: ['| [runbooks/A.md](runbooks/A.md) | **R** — cosa |  |'],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(unverified, ['runbooks/A.md']);
});

/* ------------------------------------------------------------------ */
/*  8 — checkIndexCoverage                                            */
/* ------------------------------------------------------------------ */

test('checkIndexCoverage — todo documento tiene fila', () => {
  const problems = checkIndexCoverage(
    ['product/A.md', 'runbooks/B.md'],
    [row('product/A.md', 'N'), row('runbooks/B.md', 'R')],
  );
  assert.deepEqual(problems, []);
});

test('checkIndexCoverage — un documento sin fila se reporta', () => {
  const problems = checkIndexCoverage(
    ['product/A.md', 'runbooks/B.md'],
    [row('product/A.md', 'N')],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /runbooks\/B\.md: no tiene fila/);
});

test('checkIndexCoverage — una MENCION en prosa no cuenta como fila', () => {
  const problems = checkIndexCoverage(
    ['product/A.md'],
    [row('product/B.md', 'N'), '> `product/A.md` se menciona aqui, pero no tiene fila propia.'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /product\/A\.md: no tiene fila/);
});

test('checkIndexCoverage — el destino del enlace debe ser la ruta exacta', () => {
  const problems = checkIndexCoverage(['product/A.md'], [row('product/otra.md', 'N')]);
  assert.equal(problems.length, 1);
});

/* ------------------------------------------------------------------ */
/*  9 — utilidades                                                    */
/* ------------------------------------------------------------------ */

test('classifyIndexedDate — distingue fecha, sin verificar y typo', () => {
  assert.equal(classifyIndexedDate('2026-10-26'), 'date');
  assert.equal(classifyIndexedDate('2026-10-26 (partial)'), 'date');
  assert.equal(classifyIndexedDate('—'), 'unverified');
  assert.equal(classifyIndexedDate(''), 'unverified');
  assert.equal(classifyIndexedDate('N/A'), 'unverified');
  assert.equal(classifyIndexedDate('— (sin prueba)'), 'unverified');
  assert.equal(classifyIndexedDate('2026/10/26'), 'invalid');
  assert.equal(classifyIndexedDate('26-10-2026'), 'invalid');
  assert.equal(classifyIndexedDate('revisado ayer'), 'invalid');
});

test('daysBetween — positivo cuando b es posterior', () => {
  assert.equal(daysBetween('2026-10-26', '2026-10-28'), 2);
  assert.equal(daysBetween('2026-10-28', '2026-10-26'), -2);
  assert.equal(daysBetween('2026-10-26', '2026-10-26'), 0);
});

test('daysBetween — null con una fecha ilegible', () => {
  assert.equal(daysBetween(null, '2026-10-26'), null);
  assert.equal(daysBetween('no-es-fecha', '2026-10-26'), null);
});

test('normaliseDate — quita el marcador "(partial)"', () => {
  assert.equal(normaliseDate('2026-10-26 (partial)'), '2026-10-26');
  assert.equal(normaliseDate('2026-10-26'), '2026-10-26');
  assert.equal(normaliseDate(''), null);
});

/* ------------------------------------------------------------------ */
/*  10 — el modulo no ejecuta el CLI al importarse                    */
/* ------------------------------------------------------------------ */

test('importar el modulo NO ejecuta el gate', async () => {
  // Si importar disparara el CLI, los tests de este fichero abortarian con
  // process.exit(1) cuando el repositorio real estuviera incoherente, y no
  // llegarian a ejecutar ni una asercion. Por eso main se exporta y solo se
  // invoca cuando el fichero es el punto de entrada.
  const m = await import('./check-doc-classes.mjs');
  assert.equal(typeof m.main, 'function', 'main esta exportada para poder invocarla');
  assert.equal(typeof m.checkIndexDates, 'function');
});

/* ------------------------------------------------------------------ */
/*  11 — parsePendingPaths: el formato -z de git status                */
/* ------------------------------------------------------------------ */

const NUL = String.fromCharCode(0); // separador de registros en `--porcelain -z`
const BS = String.fromCharCode(92); // barra invertida, para el caso de Windows

function statusZ(...records) {
  return records.map((r) => `${r}${NUL}`).join('');
}

test('parsePendingPaths — renombrado: entra el path NUEVO, el viejo se descarta', () => {
  // Medido contra git: `-z` emite 'R  nuevo\0viejo\0', sin la flecha del formato
  // legible. El parseo anterior aplicaba slice(3) tambien al registro viejo.
  assert.deepEqual(
    [...parsePendingPaths(statusZ('R  docs/new.md', 'docs/old.md'))],
    ['docs/new.md'],
  );
});

test('parsePendingPaths — no produce la ruta truncada del defecto', () => {
  // 'R  z.md\0a.md\0' daba {z.md, d} con el parser viejo.
  const paths = parsePendingPaths(statusZ('R  z.md', 'a.md'));
  assert.deepEqual([...paths], ['z.md']);
  assert.ok(!paths.has('d'), 'el registro emparejado no es una ruta');
});

test('parsePendingPaths — copia: mismo tratamiento que renombrado', () => {
  assert.deepEqual(
    [...parsePendingPaths(statusZ('C  docs/copia.md', 'docs/original.md'))],
    ['docs/copia.md'],
  );
});

test('parsePendingPaths — estados de una sola ruta', () => {
  const paths = parsePendingPaths(
    statusZ(' M docs/modificado.md', 'M  docs/staged.md', 'A  docs/nuevo.md', '?? docs/x.md'),
  );
  assert.deepEqual([...paths].sort(), [
    'docs/modificado.md',
    'docs/nuevo.md',
    'docs/staged.md',
    'docs/x.md',
  ]);
});

test('parsePendingPaths — un nombre que contiene " -> " NO se parte', () => {
  // La rama de flecha que se elimino leia el formato legible sobre el nombre del
  // fichero: 'docs/a -> b.md' se convertia en 'b.md', una ruta inexistente. Con
  // -z la flecha no aparece nunca, asi que el nombre se toma entero.
  assert.deepEqual([...parsePendingPaths(statusZ(' M docs/a -> b.md'))], ['docs/a -> b.md']);
});

test('parsePendingPaths — espacios dentro de la ruta se conservan', () => {
  assert.deepEqual(
    [...parsePendingPaths(statusZ('R  docs/nombre con espacio.md', 'docs/otro.md'))],
    ['docs/nombre con espacio.md'],
  );
});

test('parsePendingPaths — espacios AL FINAL y AL PRINCIPIO del nombre se conservan', () => {
  // git admite estos nombres; en `-z` la ruta es TODO lo que sigue al espacio
  // tras XY. Un trim() here nombraria otro fichero: 'docs/x.md ' dejaria de
  // reconocerse como pendiente, y el gate volveria a comparar contra la fecha
  // del commit anterior en vez de esperar al cambio sin commitear.
  const paths = parsePendingPaths(statusZ(' M docs/x.md ', ' M  docs/y.md'));
  assert.deepEqual([...paths], ['docs/x.md ', ' docs/y.md']);
});

test('parsePendingPaths — separadores de Windows normalizados a /', () => {
  assert.deepEqual([...parsePendingPaths(statusZ(` M docs${BS}a.md`))], ['docs/a.md']);
});

test('parsePendingPaths — salida vacia o con solo el NUL final: conjunto vacio', () => {
  assert.deepEqual([...parsePendingPaths('')], []);
  assert.deepEqual([...parsePendingPaths(NUL)], []);
});

test('parsePendingPaths — un registro sin prefijo XY no inventa rutas', () => {
  // El parser viejo convertia cualquier registro suelto en "los ultimos
  // caracteres de algo". Ahora se ignora: sin forma de estado no es una ruta.
  assert.deepEqual([...parsePendingPaths(statusZ('docs/huerfano.md'))], []);
});

test('parsePendingPaths — el consumo del par es necesario, no redundante', () => {
  // La forma 'XY <ruta>' ya filtra el registro emparejado... casi siempre. Pero
  // git admite nombres de fichero que PARECEN un registro de estado: renombrar un
  // fichero llamado 'R  viejo.md' emite como segundo registro exactamente esa
  // cadena. Sin consumir el par, ese nombre entraría como una ruta pendiente.
  const paths = parsePendingPaths(statusZ('R  docs/nuevo.md', 'R  docs/viejo.md'));
  assert.deepEqual(
    [...paths],
    ['docs/nuevo.md'],
    'el registro emparejado se descarta por estructura, no por parecer valido',
  );
});

function gitWorks() {
  try {
    execFileSync('git', ['--version'], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

test('parsePendingPaths — CONTRA GIT REAL: renombrado staged', (t) => {
  // Este test no confia en mi memoria del formato: le pregunta a git. Si una
  // version futura cambia como `-z` emite los renombrados, esto salta.
  if (!gitWorks()) return t.skip('git no disponible en este entorno');
  const dir = mkdtempSync(join(tmpdir(), 'docgate-zfmt-'));
  try {
    const git = (args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
    git(['init', '-q']);
    git(['config', 'user.email', 'probe@example.invalid']);
    git(['config', 'user.name', 'probe']);
    writeFileSync(join(dir, 'docs-readme.md'), 'contenido\n');
    git(['add', '-A']);
    git(['commit', '-qm', 'init']);
    git(['mv', 'docs-readme.md', 'docs-index.md']);

    const raw = execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '-z'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.deepEqual(
      [...parsePendingPaths(raw)],
      ['docs-index.md'],
      `git emite ${JSON.stringify(raw)}: debe entrar solo el path nuevo`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parsePendingPaths — CONTRA GIT REAL: modificado sin stage', (t) => {
  if (!gitWorks()) return t.skip('git no disponible en este entorno');
  const dir = mkdtempSync(join(tmpdir(), 'docgate-zmod-'));
  try {
    const git = (args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
    git(['init', '-q']);
    git(['config', 'user.email', 'probe@example.invalid']);
    git(['config', 'user.name', 'probe']);
    writeFileSync(join(dir, 'a.md'), 'uno\n');
    git(['add', '-A']);
    git(['commit', '-qm', 'init']);
    writeFileSync(join(dir, 'a.md'), 'dos\n');

    const raw = execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '-z'], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.deepEqual([...parsePendingPaths(raw)], ['a.md']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
