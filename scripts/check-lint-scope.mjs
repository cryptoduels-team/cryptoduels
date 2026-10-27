#!/usr/bin/env node
/**
 * Lint-scope guard — fails when code lives where no linter looks.
 *
 * Why this exists: `biome.json` uses `files.includes` as a positive whitelist.
 * Measured on 2026-10-27, 37 code files sat outside it, and the reason was not a
 * decision: the list was drawn in `889cc58a` to cover whatever had already been
 * formatted that day, and `subgraph/` was created afterwards (`666e95a0`). New
 * code escaped the contract silently, because nothing reported a folder that no
 * positive pattern mentions.
 *
 * Semantics, deliberately simple and deliberately not biome's matcher:
 *
 *   - a code FILE is covered when some positive pattern's literal prefix (the
 *     part before the first glob token) is a prefix of its path;
 *   - a covered file is still excluded if a `!` pattern's literal hits it;
 *   - a file nobody covers is a violation, reported at its directory, unless the
 *     directory is output (generated, dist, ...) or is registered in
 *     LINT_SCOPE_EXCEPTIONS **with a non-empty written reason**.
 *
 * An exception without a reason fails, and so does an exception that covers no
 * file any more: mute exclusions are the original defect, and stale ones are the
 * same defect outliving its purpose.
 *
 * Run: node scripts/check-lint-scope.mjs   (also wired into `pnpm test:hooks`)
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** Extensions that count as lintable source. Mirrors what biome is asked to check. */
export const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

/**
 * Path segments that mean "machine output", not "source somebody forgot to
 * whitelist". Tracked generated code is a biome hazard in particular: `biome
 * --write` over `subgraph/**` rewrote `subgraph/generated/schema.ts` and turned
 * `import { BigInt }` into `import { type BigInt }` - a value import into a
 * type-only import, in AssemblyScript.
 */
export const OUTPUT_SEGMENTS = [
  '/generated/',
  '/artifacts/',
  '/typechain-types/',
  '/node_modules/',
  '/dist/',
  '/.next/',
  '/coverage/',
  '/cache/',
];

/** Directories outside the whitelist, each WITH a written reason. */
export const LINT_SCOPE_EXCEPTIONS = {
  'scripts/e2e-integration/':
    'excluido en 889cc58a para limitar biome a lo ya formateado aquel dia. Motivo vigente ' +
    'pendiente de decision del director (docs/product/CODE-STATE.md §4): es deuda marcada, no una excepcion aprobada.',
  'apps/web/e2e-integration/':
    'cae bajo la MISMA exclusion que arriba (!**/e2e-integration) y nadie la habia contado: ' +
    'este guard la pidio por escrito. Mismo estado: deuda marcada, motivo pendiente.',
  '.deepsec/':
    'configuracion de una herramienta externa de seguridad, no fuente del producto. biome no ' +
    'debe gobernar ficheros que otra herramienta consume tal cual.',
  '':
    'ficheros sueltos en la raiz. Hoy solo `abi-check.ts`, huerfano incompilable que se elimina ' +
    'en el PR #1548; esta excepcion debe desaparecer cuando ese merge entre en main.',
};

export function isCodeFile(file) {
  return CODE_EXTENSIONS.some((ext) => file.endsWith(ext));
}

export function isOutput(file) {
  const path = `/${file}`;
  return OUTPUT_SEGMENTS.some((segment) => path.includes(segment));
}

/** Literal prefix of a positive pattern: 'apps/', 'scripts/', or '' if it globs from the root. */
export function positivePrefix(pattern) {
  if (pattern.startsWith('!')) return null;
  const segments = pattern.split('/');
  const literal = [];
  for (const segment of segments) {
    if (/[*?{[]/.test(segment)) break;
    literal.push(segment);
  }
  // A pattern with no glob token names a single FILE, not an area. This guard does
  // not pretend to resolve that shape: returning null makes the file show up as
  // uncovered, which is the visible, fail-closed direction. Inventing a directory
  // prefix here would have handed whole unlinted folders a green light.
  if (literal.length === segments.length) return null;
  return literal.length === 0 ? '' : `${literal.join('/')}/`;
}

// Does a `!` exclusion hit this file? Biome's negations here are of two kinds:
// a directory anywhere in the tree (`!**` + `/**/dist`) or a bare file name
// (`next-env.d.ts`). Writing those patterns literally inside a block comment is
// how this file broke once: `*/` closes the comment. Comparing literals, not
// globs, is enough for both shapes.
export function negationHits(file, pattern) {
  const literal = pattern.slice(1).replace(/^(\*\*\/)+/, '');
  if (literal === '') return true;
  if (literal.includes('*') || literal.includes('?')) {
    // Only `**/x` shapes appear in this repository's config; anything richer is
    // unsupported here rather than guessed at.
    const tail = literal.split('/').pop();
    return file.endsWith(`/${tail}`) || file === tail;
  }
  return file.endsWith(`/${literal}`) || file.includes(`/${literal}/`) || file === literal;
}

/**
 * @param {string[]} files    tracked paths
 * @param {string[]} includes biome.json files.includes
 * @param {Record<string,string>} exceptions dir prefix -> written reason
 * @returns {{violations: Array<{file:string,dir:string}>, stale: string[]}}
 */
export function classifyFiles(files, includes, exceptions = LINT_SCOPE_EXCEPTIONS) {
  const positives = includes.map(positivePrefix).filter((prefix) => prefix !== null);
  const wholeTree = positives.includes('');
  const specific = positives.filter((prefix) => prefix !== '');
  const negations = includes.filter((pattern) => pattern.startsWith('!'));

  const violations = [];
  const usedDirs = new Set();

  for (const file of files) {
    if (!isCodeFile(file)) continue;
    if (isOutput(file)) continue;

    const covered = wholeTree || specific.some((prefix) => file.startsWith(prefix));
    const excluded = negations.some((pattern) => negationHits(file, pattern));
    const dir = `${dirname(file)}/`.replace(/^\.$\/$/, '').replace(/^\.\//, '');
    // Una excepcion cubre su directorio y TODO lo que cuelga de el: se registra la
    // carpeta padre, no cada subcarpeta. La clave vacia es la raiz y solo casa con la
    // raiz, porque `dir.startsWith('')` es siempre verdad y esa excepcion se habria
    // tragado el arbol entero.
    const reasonKey = Object.keys(exceptions)
      .filter((key) => (key === '' ? dir === '' : dir === key || dir.startsWith(key)))
      .sort((a, b) => b.length - a.length)[0];
    const excepted = reasonKey !== undefined;

    if (covered && !excluded) continue;
    if (excluded && excepted) {
      usedDirs.add(reasonKey);
      continue;
    }
    if (excluded && !excepted) {
      // Excluded by the whitelist but nobody wrote down why: the mute exclusion.
      violations.push({
        file,
        dir,
        kind: 'unexplained-exclusion',
      });
      continue;
    }
    if (excepted) {
      if (String(exceptions[reasonKey] ?? '').trim() === '') {
        violations.push({ file, dir, kind: 'exception-without-reason' });
      } else {
        usedDirs.add(reasonKey);
      }
      continue;
    }
    violations.push({ file, dir, kind: 'uncovered' });
  }

  const stale = Object.keys(exceptions).filter((dir) => !usedDirs.has(dir));
  return { violations, stale };
}

/** Human messages for the classification. Kept apart so tests assert on codes. */
export function describeViolation({ file, dir, kind }) {
  const where = dir === '' ? '(raiz)' : dir;
  switch (kind) {
    case 'uncovered':
      return (
        `${file} (${where}): contiene codigo y ningun patron positivo de ` +
        `biome.json files.includes lo cubre. Anadelo a la lista blanca o registre la carpeta ` +
        `en LINT_SCOPE_EXCEPTIONS con un motivo.`
      );
    case 'unexplained-exclusion':
      return (
        `${file} (${where}): excluido por un patron "!" sin motivo registrado. Una exclusion ` +
        `que nadie puede leer es exactamente como se pudrio la lista blanca.`
      );
    case 'exception-without-reason':
      return `${where}: registrado como excepcion con motivo vacio. Escribe por que, o quitala.`;
    default:
      return `${file}: ${kind}`;
  }
}

export function trackedFiles(cwd = REPO_ROOT) {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' });
  return out
    .split('\0')
    .filter((line) => line.length > 0)
    .map((file) => file.split('\\').join('/'));
}

/**
 * The whitelist as biome itself reads it: the file in the working tree.
 *
 * Reading HEAD instead was my first instinct and it is wrong twice over. It
 * breaks the commit that fixes a gap (the guard would reject the very change that
 * adds the pattern, because HEAD still lacks it), and it is not what biome uses
 * when it lints. In CI the worktree IS the committed state, so nothing is hidden.
 */
export function loadIncludes(configPath = join(REPO_ROOT, 'biome.json')) {
  return JSON.parse(readFileSync(configPath, 'utf8')).files.includes;
}

export function main() {
  let files;
  let includes;
  try {
    files = trackedFiles();
    includes = loadIncludes();
  } catch (error) {
    // Silently passing would be the worst outcome: the guard would report while
    // checking nothing.
    console.error(`✖ Lint-scope: no se pudo leer git o biome.json (${error.message}).`);
    return 1;
  }

  const { violations, stale } = classifyFiles(files, includes);
  const problems = [...violations.map(describeViolation)];
  for (const dir of stale) {
    problems.push(
      `excepcion muerta: ${dir || '(raiz)'} no deja fuera ningun fichero hoy. Retírala del mapa.`,
    );
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(`✖ Lint-scope: ${problem}`);
    console.error(`\n${problems.length} problema(s): el lint no cubre todo el codigo.`);
    return 1;
  }

  const codeCount = files.filter((file) => isCodeFile(file) && !isOutput(file)).length;
  console.log(
    `✔ Lint-scope: ${codeCount} ficheros de codigo fuente trazados; cada uno cubierto por ` +
      `files.includes, o excluido con motivo registrado (${Object.keys(LINT_SCOPE_EXCEPTIONS).length} excepcion(es)).`,
  );
  return 0;
}

// Importing this module must never run the CLI: the test suite imports it.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main());
}
