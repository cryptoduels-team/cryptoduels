import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  checkSources,
  findTypeOnlyImports,
  isAssemblyScriptPath,
  main,
  REPO_ROOT,
  trackedAssemblyScriptFiles,
} from './check-assemblyscript-syntax.mjs';

const CLI_URL = new URL('./check-assemblyscript-syntax.mjs', import.meta.url).href;

test('detecta `import type` (la forma que biome introdujo y asc rechaza)', () => {
  const found = findTypeOnlyImports("import type { DuelCreated } from '../generated/x';\n");
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'import-type');
  assert.equal(found[0].line, 1);
});

test('detecta el especificador `type` en linea dentro de las llaves', () => {
  const found = findTypeOnlyImports(
    "import { type Address, BigInt, Bytes } from '@graphprotocol/graph-ts';\n",
  );
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'inline-type-specifier');
});

test('acepta el import de valor que AssemblyScript si compila', () => {
  assert.deepEqual(
    findTypeOnlyImports("import { BigInt, Bytes, Address } from '@graphprotocol/graph-ts';\n"),
    [],
  );
});

test('no se dispara con prosa o comentarios que mencionan la sintaxis', () => {
  const source =
    '// useImportType convierte esto en `import type`, y asc no lo parsea\nexport const x = 1;\n';
  assert.deepEqual(findTypeOnlyImports(source), []);
});

test('el escala es solo lo que compila asc: src y tests, no tests-node', () => {
  assert.ok(isAssemblyScriptPath('subgraph/src/mapping.ts'));
  assert.ok(isAssemblyScriptPath('subgraph/tests/duel-lifecycle.test.ts'));
  assert.ok(!isAssemblyScriptPath('subgraph/tests-node/graph-ts-stubs.ts'));
  assert.ok(!isAssemblyScriptPath('apps/worker/src/index.ts'));
  assert.ok(!isAssemblyScriptPath('subgraph/src/notes.md'));
});

test('checkSources nombra fichero y linea del problema', () => {
  const problems = checkSources([
    { file: 'subgraph/src/mapping.ts', source: "import type { A } from 'b';\n" },
    { file: 'subgraph/tests/ok.test.ts', source: "import { A } from 'b';\n" },
  ]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^subgraph\/src\/mapping\.ts:1: import-type/);
});

test('CONTRA EL REPO REAL: los ficheros asc compilables no usan sintaxis de TypeScript', () => {
  const files = trackedAssemblyScriptFiles();
  assert.ok(files.length >= 3, `se esperaban los ficheros asc reales, vistos: ${files.length}`);
  const sources = files.map((file) => ({
    file,
    source: readFileSync(join(REPO_ROOT, file), 'utf8'),
  }));
  assert.deepEqual(checkSources(sources), []);
});

test('importar el modulo no ejecuta el CLI', () => {
  const r = execFileSync('node', ['--input-type=module', '-e', `await import('${CLI_URL}');`], {
    encoding: 'utf8',
  });
  assert.equal(r.trim(), '');
});

test('el CLI da verde sobre el arbol actual', () => {
  assert.equal(main(), 0);
});
