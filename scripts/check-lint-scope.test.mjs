/**
 * Tests for scripts/check-lint-scope.mjs — the lint whitelist guard.
 *
 * The guard's observable behaviour is "CI fails" or "CI does not". A guard that
 * silently stops checking is the exact defect it exists to prevent, so every rule
 * here is asserted in both directions: what it blocks, and what it must NOT
 * block. Pure functions only; no git, no disk.
 *
 * Run via:
 *   node --test scripts/check-lint-scope.test.mjs
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  classifyFiles,
  describeViolation,
  isCodeFile,
  isOutput,
  negationHits,
  positivePrefix,
} from './check-lint-scope.mjs';

/* El config real del repo, reducido a lo que estas reglas necesitan. */
const INCLUDES = [
  'apps/**/*.{ts,tsx,js,jsx}',
  'contracts/**/*.ts',
  'packages/**/*.{ts,tsx,js,jsx}',
  'scripts/**/*.{ts,js,mjs}',
  'skills/**/*.mjs',
  '.pi/extensions/**/*.ts',
  '!**/dist',
  '!**/node_modules',
  '!**/e2e-integration',
  '!**/next-env.d.ts',
];

const EX = {
  'scripts/e2e-integration/': 'motivo escrito',
  'apps/web/e2e-integration/': 'motivo escrito',
  '.deepsec/': 'herramienta externa',
  '': 'ficheros sueltos en la raiz',
};

/* ------------------------------------------------------------------ */
/*  1 — prefixes and matching                                          */
/* ------------------------------------------------------------------ */

test('positivePrefix — el literal antes del primer token glob', () => {
  assert.equal(positivePrefix('apps/**/*.{ts,tsx}'), 'apps/');
  assert.equal(positivePrefix('scripts/hooks/**'), 'scripts/hooks/');
  assert.equal(positivePrefix('.pi/extensions/**/*.ts'), '.pi/extensions/');
});

test('positivePrefix — un patron de fichero concreto no se disfraza de directorio', () => {
  // Sin token glob el patron nombra UN fichero. Devolver null hace que se reporte
  // como sin cubrir: es el lado visible del fallo. Inventarnos un prefijo de
  // directorio habria dado verde a carpetas enteras sin comprobar.
  assert.equal(positivePrefix('contracts/tsconfig.json'), null);
});

test('positivePrefix — patron que globea desde la raiz cubre todo', () => {
  assert.equal(positivePrefix('**/*.ts'), '');
});

test('positivePrefix — las negaciones no son cubrimiento', () => {
  assert.equal(positivePrefix('!**/dist'), null);
});

test('negationHits — carpeta en cualquier nivel y nombre suelto', () => {
  assert.ok(negationHits('apps/web/dist/x.ts', '!**/dist'));
  assert.ok(negationHits('packages/shared/node_modules/y.ts', '!**/node_modules'));
  assert.ok(negationHits('apps/web/next-env.d.ts', '!**/next-env.d.ts'));
  assert.ok(!negationHits('apps/web/src/x.ts', '!**/dist'));
});

/* ------------------------------------------------------------------ */
/*  2 — que cuenta como codigo y como salida                           */
/* ------------------------------------------------------------------ */

test('isCodeFile — extensiones de fuente', () => {
  for (const f of ['a.ts', 'a.tsx', 'a.js', 'a.jsx', 'a.mjs', 'a.cjs']) {
    assert.ok(isCodeFile(f), f);
  }
  for (const f of ['a.json', 'a.md', 'a.sol', 'a.yml']) {
    assert.ok(!isCodeFile(f), f);
  }
});

test('isOutput — codigo generado no es fuente que nadie debio blanquear', () => {
  assert.ok(isOutput('subgraph/generated/schema.ts'));
  assert.ok(isOutput('contracts/artifacts/x.json/Foo.ts'));
  assert.ok(isOutput('contracts/typechain-types/x.ts'));
  assert.ok(!isOutput('subgraph/src/mapping.ts'));
});

/* ------------------------------------------------------------------ */
/*  3 — la regla: cubrir, o dar una razon escrita                      */
/* ------------------------------------------------------------------ */

test('classifyFiles — arbol cubierto: sin problemas', () => {
  const { violations, stale } = classifyFiles(
    ['apps/web/src/x.ts', 'scripts/hooks/y.mjs', 'packages/shared/z.ts'],
    INCLUDES,
    EX,
  );
  assert.deepEqual(violations, []);
  // Las excepciones que no dejan fuera ningun fichero se reportan aparte.
  assert.equal(stale.length, 4, 'ninguna de las 4 excepciones aplica a este arbol');
});

test('classifyFiles — carpeta nueva con codigo, fuera de la lista: BLOQUEA', () => {
  // El defecto original: subgraph/ se anadio despues de dibujar la lista y nada lo dijo.
  const { violations } = classifyFiles(['subgraph/src/mapping.ts'], INCLUDES, EX);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].kind, 'uncovered');
  assert.equal(violations[0].dir, 'subgraph/src/');
});

test('classifyFiles — excluido con "!" sin motivo escrito: BLOQUEA', () => {
  // Esta es la diferencia entre una decision y una exclusion muda.
  const { violations } = classifyFiles(
    ['apps/web/e2e-integration/x.spec.ts'],
    INCLUDES,
    {}, // sin mapa de excepciones
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].kind, 'unexplained-exclusion');
});

test('classifyFiles — excluido con motivo: pasa', () => {
  const { violations } = classifyFiles(['apps/web/e2e-integration/x.spec.ts'], INCLUDES, EX);
  assert.deepEqual(violations, []);
});

test('classifyFiles — la excepcion cubre los subdirectorios, no hace falta registrarlos', () => {
  // Motivo de diseno: se registro `scripts/e2e-integration/`, no cada carpeta dentro.
  const { violations } = classifyFiles(
    ['scripts/e2e-integration/lib/a.ts', 'scripts/e2e-integration/lib/deep/b.ts'],
    INCLUDES,
    { 'scripts/e2e-integration/': 'motivo' },
  );
  assert.deepEqual(violations, []);
});

test('classifyFiles — excepcion con motivo vacio: BLOQUEA', () => {
  const { violations } = classifyFiles(['weird/dir/a.ts'], INCLUDES, { 'weird/dir/': '   ' });
  assert.equal(violations.length, 1);
  assert.equal(violations[0].kind, 'exception-without-reason');
});

test('classifyFiles — la clave de raiz NO se traga el arbol', () => {
  // Regresion mia: `dir.startsWith('')` es siempre verdad. Si la clave vacia casa
  // con todo, el guard deja de existir y da verde para siempre.
  const { violations } = classifyFiles(['abi-check.ts', 'subgraph/src/mapping.ts'], INCLUDES, {
    '': 'un fichero suelto en la raiz',
  });
  assert.equal(violations.length, 1, 'solo el fichero sin cubrir debe fallar');
  assert.equal(violations[0].dir, 'subgraph/src/');
});

test('classifyFiles — fichero suelto en la raiz, con su excepcion: pasa', () => {
  const { violations } = classifyFiles(['abi-check.ts'], INCLUDES, {
    '': 'huerfano en la raiz, se elimina en #1548',
  });
  assert.deepEqual(violations, []);
});

test('classifyFiles — excepcion muerta: se reporta', () => {
  const { violations, stale } = classifyFiles(['apps/web/src/x.ts'], INCLUDES, {
    'borro-hace-tiempo/': 'ya no existe',
  });
  assert.deepEqual(violations, []);
  assert.deepEqual(stale, ['borro-hace-tiempo/']);
});

test('classifyFiles — codigo generado no genera exigencia', () => {
  const { violations } = classifyFiles(['subgraph/generated/schema.ts'], INCLUDES, {});
  assert.deepEqual(violations, []);
});

test('classifyFiles — todo el arbol cubierto por un patron global', () => {
  const { violations } = classifyFiles(['cualquier/cosa.ts', 'otro/x/y.ts'], ['**/*.ts'], {});
  assert.deepEqual(violations, []);
});

/* ------------------------------------------------------------------ */
/*  4 — mensajes                                                       */
/* ------------------------------------------------------------------ */

test('describeViolation — no duplica la ruta del directorio', () => {
  // El borrador imprimia `dir + file`, y el file ya llevaba el dir: mensajes con
  // la ruta escrita dos veces, ilegibles en CI.
  const message = describeViolation({
    file: 'scripts/e2e-integration/lib/x.ts',
    dir: 'scripts/e2e-integration/lib/',
    kind: 'unexplained-exclusion',
  });
  assert.ok(!message.includes('scripts/e2e-integration/lib/scripts/'), message);
  assert.match(message, /sin motivo registrado/);
});

test('describeViolation — la raiz se nombra, no se deja vacia', () => {
  const message = describeViolation({ file: 'abi-check.ts', dir: '', kind: 'uncovered' });
  assert.match(message, /\(raiz\)/);
});

/* ------------------------------------------------------------------ */
/*  5 — importar no ejecuta el CLI                                     */
/* ------------------------------------------------------------------ */

test('importar el modulo NO ejecuta el guard', async () => {
  const m = await import('./check-lint-scope.mjs');
  assert.equal(typeof m.main, 'function');
  assert.equal(typeof m.loadIncludes, 'function');
});
