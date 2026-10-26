/**
 * Tests for scripts/hooks/check-doc-classes.mjs — documentation taxonomy gate.
 *
 * The gate's externally observable behaviour is "this commit is blocked" or "it
 * is not". None of that was proved by any automated assertion, which is a gap
 * in a gate that runs on every commit that touches documentation: a regression
 * would be silent until it either blocked a developer for no reason, or let a
 * broken document through.
 *
 * The checks below exercise every branch of the pure functions the CLI uses.
 * They run without disk, git or network: git is injected as a function.
 *
 * Run via:
 *   node --test scripts/hooks/check-doc-classes.test.mjs
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  checkAdrClasses,
  checkClassMap,
  checkConstitutionClasses,
  checkIndexCoverage,
  checkIndexDates,
  checkProductHeaders,
  classifyIndexedDate,
  daysBetween,
  declaredClassOf,
  declaredVersionOf,
  headerText,
  normaliseDate,
} from './check-doc-classes.mjs';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const DOC_OK = [
  '# Doc',
  '',
  '> **Clase: N** · Versión **1.0** · 2026-10-26',
  '',
  '## Seccion',
  'Cuerpo.',
].join('\n');

/** Construye una fila de indice como las que usa docs/README.md. */
function indexRow({ link, label = '**N** — cosa', date = '2026-10-26', target }) {
  return `| [${link}](${target ?? link}) | ${label} | ${date} |`;
}

/** gitDateFor de mentira: devuelve la fecha del mapa, o null si no esta. */
function fakeGit(dates, { fail = false } = {}) {
  return (relPath) => {
    if (fail) return { error: 'git log fallo' };
    return { date: dates[relPath] ?? null };
  };
}

/* ------------------------------------------------------------------ */
/*  1 — header parsing                                                 */
/* ------------------------------------------------------------------ */

test('declaredClassOf — lee "Clase: N" y "Clase F"', () => {
  assert.equal(declaredClassOf('> **Clase: N** · Versión **1.0**'), 'N');
  assert.equal(declaredClassOf('> **Clase F** · Versión **1.0**'), 'F');
  assert.equal(declaredClassOf('> **Clase: D** · Version **2.0**'), 'D');
});

test('declaredClassOf — null cuando no hay clase', () => {
  assert.equal(declaredClassOf('# Doc\n\nSin clase.'), null);
});

test('declaredVersionOf — lee la version', () => {
  assert.equal(declaredVersionOf('> **Clase: N** · Versión **2.1**'), '2.1');
  assert.equal(declaredVersionOf('> **Clase: N** · Version **3.0**'), '3.0');
  assert.equal(declaredVersionOf('> **Clase: N**'), null);
});

test('headerText — corta en el primer "## " y tolera preambulo largo', () => {
  const long = ['# Doc', ...Array(20).fill('> preambulo'), '## Seccion', 'cuerpo'].join('\n');
  const header = headerText(long);
  assert.ok(header.includes('preambulo'), 'el preambulo sigue en la cabecera');
  assert.ok(!header.includes('cuerpo'), 'el cuerpo queda fuera');
  // La clase declarada despues de 20 lineas de preambulo debe seguir encontrandose.
  assert.equal(declaredClassOf('> **Clase: N**\n' + long), 'N');
});

test('headerText — sin "## " usa el tope de 40 lineas', () => {
  const many = Array(80).fill('linea').join('\n');
  assert.equal(headerText(many).split('\n').length, 40);
});

/* ------------------------------------------------------------------ */
/*  2 — checkProductHeaders                                            */
/* ------------------------------------------------------------------ */

test('checkProductHeaders — camino feliz: nada que reportar', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: DOC_OK }],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.deepEqual(problems, []);
});

test('checkProductHeaders — sin clase en la cabecera', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: '# Sin clase' }],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no declara su clase/);
});

test('checkProductHeaders — sin version en la cabecera', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: '> **Clase: N**' }],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no declara su version/);
});

test('checkProductHeaders — clase invalida', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: '> **Clase: X** · Versión **1.0**' }],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no es valida/);
});

test('checkProductHeaders — la clase del indice no coincide con la cabecera', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: DOC_OK }],
    [indexRow({ link: 'product/A.md', label: '**F** — cosa' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /cabecera dice clase N pero el indice dice F/);
});

test('checkProductHeaders — el documento no aparece en el indice', () => {
  const problems = checkProductHeaders([{ name: 'A.md', text: DOC_OK }], []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no aparece en el indice/);
});

test('checkProductHeaders — la fila del indice no empieza por una clase', () => {
  const problems = checkProductHeaders(
    [{ name: 'A.md', text: DOC_OK }],
    ['| [product/A.md](product/A.md) | cosa | 2026-10-26 |'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no empieza por una clase/);
});

/* ------------------------------------------------------------------ */
/*  3 — checkClassMap                                                  */
/* ------------------------------------------------------------------ */

test('checkClassMap — el documento esta en el mapa: sin problemas', () => {
  const problems = checkClassMap(
    ['A.md'],
    ['| **N — Norma** | [`A`](product/A.md) |', indexRow({ link: 'product/A.md' })],
  );
  assert.deepEqual(problems, []);
});

test('checkClassMap — el documento falta en el mapa', () => {
  const problems = checkClassMap(['A.md'], [indexRow({ link: 'product/A.md' })]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no aparece en el mapa de clases/);
});

/* ------------------------------------------------------------------ */
/*  4 — checkConstitutionClasses                                       */
/* ------------------------------------------------------------------ */

test('checkConstitutionClasses — constitucion marcada como N: sin problemas', () => {
  const problems = checkConstitutionClasses(
    ['C.md'],
    [indexRow({ link: 'constitutions/C.md', label: '**N** — dominio' })],
  );
  assert.deepEqual(problems, []);
});

test('checkConstitutionClasses — constitucion que no es N', () => {
  const problems = checkConstitutionClasses(
    ['C.md'],
    [indexRow({ link: 'constitutions/C.md', label: '**F** — dominio' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /debe ser clase N/);
});

test('checkConstitutionClasses — constitucion ausente del indice', () => {
  const problems = checkConstitutionClasses(['C.md'], []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no aparece en el indice/);
});

/* ------------------------------------------------------------------ */
/*  5 — checkAdrClasses                                               */
/* ------------------------------------------------------------------ */

test('checkAdrClasses — ADR sin etiqueta de clase: sin problemas', () => {
  const problems = checkAdrClasses(
    ['001-x.md'],
    ['| [adr/001-x.md](adr/001-x.md) | Decisión | 2026-08-01 |'],
  );
  assert.deepEqual(problems, []);
});

test('checkAdrClasses — ADR etiquetado como norma', () => {
  const problems = checkAdrClasses(
    ['001-x.md'],
    ['| **N** — [adr/001-x.md](adr/001-x.md) | Decisión | 2026-08-01 |'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /un ADR es clase D/);
});

/* ------------------------------------------------------------------ */
/*  6 — checkIndexDates: la comprobacion central                        */
/* ------------------------------------------------------------------ */

test('checkIndexDates — indice al dia: sin problemas', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-26' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — indice ATRASADO: se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-01' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /25 dias atras/);
});

test('checkIndexDates — el indice PUEDE ser posterior al commit (revisaste despues)', () => {
  // El caso legitimo: revisas hoy y lo commiteas manana. La anotacion va un dia
  // por delante del commit y eso no es un defecto.
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-27' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — un dia de diferencia se tolera', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-25' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, [], 'un dia de desfase no se reporta');
});

test('checkIndexDates — dos dias de retraso SI se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-24' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
});

test('checkIndexDates — los ADR quedan fuera de la comprobacion', () => {
  // Su columna es la fecha de la DECISION, inmutable, no la del ultimo cambio.
  const { problems } = checkIndexDates({
    indexLines: ['| [adr/001-x.md](adr/001-x.md) | Decisión | 2026-08-01 |'],
    gitDateFor: fakeGit({ 'docs/adr/001-x.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

test('checkIndexDates — un fallo de git BLOQUEA, no se salta', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md' })],
    gitDateFor: fakeGit({}, { fail: true }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /git log fallo/);
});

test('checkIndexDates — documento sin commit y sin cambios pendientes: se reporta', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md' })],
    gitDateFor: fakeGit({}),
    pendingPaths: new Set(),
    fallbackDateFor: () => '2026-10-26',
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no tiene commit/);
});

test('checkIndexDates — documento sin commit pero pendiente: usa la fecha de creacion', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026-10-26' })],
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
    indexLines: [indexRow({ link: 'constitutions/C.md', date: '2026-10-26 (partial)' })],
    gitDateFor: fakeGit({ 'docs/constitutions/C.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
});

/* --- R3-date-silent-skip: la fecha ilegible no puede saltarse en silencio --- */

test('checkIndexDates — una fecha con typo BLOQUEA (no se salta en silencio)', () => {
  // Antes, "2026/10/26" hacia que daysBetween devolviera null y la fila se
  // saltara sin avisar, mientras el gate imprimia que habia verificado todas
  // las filas. Es el fallo que el propio codigo llama "el peor resultado".
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: '2026/10/26' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no es una fecha ISO valida/);
});

test('checkIndexDates — texto arbitrario en la fecha BLOQUEA', () => {
  const { problems } = checkIndexDates({
    indexLines: [indexRow({ link: 'product/A.md', date: 'revisado ayer' })],
    gitDateFor: fakeGit({ 'docs/product/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no es una fecha ISO valida/);
});

test('checkIndexDates — "—" es un marcador de sin verificar, no un error', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: [indexRow({ link: 'runbooks/A.md', date: '—' })],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, [], 'un marcador deliberado no bloquea');
  assert.deepEqual(unverified, ['runbooks/A.md'], 'pero SI se cuenta');
});

test('checkIndexDates — "— (sin prueba)" tambien es un marcador', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: [indexRow({ link: 'runbooks/A.md', date: '— (sin prueba)' })],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(unverified, ['runbooks/A.md']);
});

test('checkIndexDates — una celda de fecha vacia es "sin verificar", no error', () => {
  const { problems, unverified } = checkIndexDates({
    indexLines: ['| [runbooks/A.md](runbooks/A.md) | cosa |  |'],
    gitDateFor: fakeGit({ 'docs/runbooks/A.md': '2026-10-26' }),
    pendingPaths: new Set(),
    fallbackDateFor: () => null,
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(unverified, ['runbooks/A.md']);
});

/* --- classifyIndexedDate: los tres casos --- */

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

/* ------------------------------------------------------------------ */
/*  7 — checkIndexCoverage                                             */
/* ------------------------------------------------------------------ */

test('checkIndexCoverage — todo documento tiene fila', () => {
  const problems = checkIndexCoverage(
    ['product/A.md', 'runbooks/B.md'],
    [indexRow({ link: 'product/A.md' }), indexRow({ link: 'runbooks/B.md' })],
  );
  assert.deepEqual(problems, []);
});

test('checkIndexCoverage — un documento sin fila se reporta', () => {
  const problems = checkIndexCoverage(
    ['product/A.md', 'runbooks/B.md'],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /runbooks\/B\.md: no tiene fila/);
});

test('checkIndexCoverage — el propio indice esta exento', () => {
  const problems = checkIndexCoverage(
    ['README.md', 'product/A.md'],
    [indexRow({ link: 'product/A.md' })],
  );
  assert.deepEqual(problems, []);
});

test('checkIndexCoverage — una MENCION en prosa no cuenta como fila', () => {
  // La fila de otro documento puede citar la ruta en su columna "Cubre". Eso no
  // es una fila propia: el documento seguiria sin entrada en el indice.
  const problems = checkIndexCoverage(
    ['product/A.md'],
    [
      indexRow({ link: 'product/B.md' }),
      '> `product/A.md` se menciona aqui, pero no tiene fila propia.',
    ],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0], /product\/A\.md: no tiene fila/);
});

test('checkIndexCoverage — el destino del enlace debe ser la ruta exacta', () => {
  // Un enlace a otro documento con nombre parecido no cubre este.
  const problems = checkIndexCoverage(
    ['product/A.md'],
    ['| [otra](product/otra.md) | cosa | 2026-10-26 |'],
  );
  assert.equal(problems.length, 1);
});

/* ------------------------------------------------------------------ */
/*  8 — utilidades                                                     */
/* ------------------------------------------------------------------ */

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
/*  9 — el modulo no ejecuta el CLI al importarse                     */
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
