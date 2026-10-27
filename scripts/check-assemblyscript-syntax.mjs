#!/usr/bin/env node
/**
 * AssemblyScript syntax guard — blocks TypeScript-only import forms that `asc`
 * cannot parse.
 *
 * Why this exists (measured, not theoretical): enabling biome over `subgraph/**`
 * let `lint/style/useImportType` rewrite `import { Address } from
 * '@graphprotocol/graph-ts'` into `import { type Address, ... }` and
 * `import type { ... }`. That is valid TypeScript and **invalid AssemblyScript**:
 * `graph build` died with `ERROR TS1005: '}' expected` in src/mapping.ts(1,10),
 * and it reached `main` because no local gate runs the AS compiler and CI could
 * not run (account limits). The rule is now off for `subgraph/**`, but a config
 * can be edited by anyone; this check keeps the *contract* enforced.
 *
 * Scope: files `asc` actually compiles — `subgraph/src/**` and `subgraph/tests/**`
 * (matchstick suites). NOT `subgraph/tests-node/**`, which runs under tsx and may
 * use every TypeScript form.
 *
 * Run: node scripts/check-assemblyscript-syntax.mjs  (also in `pnpm test:hooks`)
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** Directories compiled by `asc`, where TypeScript-only syntax is a build break. */
export const AS_SOURCE_DIRS = ['subgraph/src/', 'subgraph/tests/'];

/**
 * `import type {...}` and any inline `{ type X }` specifier inside an import.
 * Comments are skipped: only lines that begin (after whitespace) with `import`
 * are inspected, so prose that mentions the syntax does not trip the gate.
 */
export function findTypeOnlyImports(source) {
  const problems = [];
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!/^import\b/.test(trimmed)) continue;
    if (/^import\s+type\b/.test(trimmed)) {
      problems.push({ line: i + 1, kind: 'import-type', text: trimmed });
      continue;
    }
    const braceSpec = trimmed.match(/import\s*\{([^}]*)\}/);
    if (braceSpec && /(^|[{,\s])type\s+[A-Za-z_$]/.test(braceSpec[1])) {
      problems.push({ line: i + 1, kind: 'inline-type-specifier', text: trimmed });
    }
  }
  return problems;
}

export function isAssemblyScriptPath(file) {
  const normalized = file.split('\\').join('/');
  return AS_SOURCE_DIRS.some((dir) => normalized.startsWith(dir)) && normalized.endsWith('.ts');
}

export function checkSources(sources) {
  const problems = [];
  for (const { file, source } of sources) {
    for (const found of findTypeOnlyImports(source)) {
      problems.push(
        `${file}:${found.line}: ${found.kind} — asc no parsea esta forma (${found.text.slice(0, 72)})`,
      );
    }
  }
  return problems;
}

export function trackedAssemblyScriptFiles(cwd = REPO_ROOT) {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...AS_SOURCE_DIRS],
    {
      cwd,
      encoding: 'utf8',
    },
  );
  return (
    out
      .split('\0')
      .filter((line) => line.length > 0 && isAssemblyScriptPath(line))
      // --others lista rutas relativas al cwd del repo; las normalizamos igual.
      .map((line) => line.split('\\').join('/'))
  );
}

export function main() {
  let files;
  try {
    files = trackedAssemblyScriptFiles();
  } catch (error) {
    console.error(`✖ AS-syntax: git ls-files fallo (${error.message}). No se da verde sin ver.`);
    return 1;
  }
  const sources = [];
  for (const file of files) {
    try {
      sources.push({ file, source: readFileSync(join(REPO_ROOT, file), 'utf8') });
    } catch (error) {
      console.error(`✖ AS-syntax: no se pudo leer ${file} (${error.message}).`);
      return 1;
    }
  }
  const problems = checkSources(sources);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✖ AS-syntax: ${problem}`);
    console.error(
      '\nAssemblyScript no compila con esas formas de import. Usa import de valor sin `type`.',
    );
    return 1;
  }
  console.log(
    `✔ AS-syntax: ${sources.length} ficheros compilados por asc revisados; ningún import type de TypeScript.`,
  );
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main());
}
