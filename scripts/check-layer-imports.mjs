#!/usr/bin/env node
/**
 * Hexagonal layer gate — ADR-0030 §3.
 *
 * ARCHITECTURE.md:279, quoted by the ADR: "ningún archivo bajo `domain/` importa
 * `viem`, `ioredis`, `ws`, `next` ni `express` [...] comprobable con un test de
 * imports y debe existir antes de declarar un módulo migrado. Sin ese test, la
 * arquitectura es una intención, no una garantía."
 *
 * What it checks, over every source file under a `domain/` directory:
 *   - infrastructure-import  a runtime OR type import of viem, ioredis, ws, next,
 *                            express, node:fs, node:child_process, plus dynamic imports
 *   - clock-read             Date.now(), new Date() with no argument, performance.now()
 *   - environment-read       process.env
 *
 * Deliberate tolerance: `new Date(value)` and `Date.parse(value)` are parsing, not
 * reading the clock, so they pass. A gate that cries wolf gets switched off.
 *
 * Limits, stated: this is a textual scan, not a parser. It reads quoted specifiers
 * after `from`, in side-effect imports and in dynamic imports. It does not resolve
 * aliases, follow re-exports to find the real origin, or understand wrappers.
 *
 * Exit code: 0 when clean, 1 when at least one violation is found.
 * Usage: node scripts/check-layer-imports.mjs [--root <dir>]
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Modules the domain must never see (ADR-0030 §2). Matched as `name` or `name/...`. */
export const FORBIDDEN_SPECIFIERS = [
  'viem',
  'ioredis',
  'ws',
  'next',
  'express',
  'node:fs',
  'node:child_process',
  // randomness is a boundary like the clock: a rule that draws a random number
  // cannot be reasoned about or replayed. Inject it, do not import it.
  'node:crypto',
];

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.js', '.mjs']);
const TEST_SUFFIXES = ['.test.ts', '.test.tsx', '.spec.ts', '.spec.tsx', '.test.mjs'];
const PRUNED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  '.tgrep',
  '.deepsec',
  'dist',
  'build',
  'coverage',
  'artifacts',
  'cache',
  'typechain-types',
]);

const toPosix = (path) => path.split(sep).join('/');

/**
 * True when a repository-relative path is a `domain/` source file the gate governs.
 * Tests are excluded: a domain test may legitimately import a fixture or a type it
 * does not own, and the production surface is what the ADR protects.
 */
export function isDomainSourcePath(path) {
  const posix = toPosix(path);
  if (!posix.includes('/domain/')) return false;
  if (TEST_SUFFIXES.some((suffix) => posix.endsWith(suffix))) return false;
  return SOURCE_EXTENSIONS.has(posix.slice(posix.lastIndexOf('.')));
}

function isForbiddenSpecifier(specifier) {
  return FORBIDDEN_SPECIFIERS.some(
    (forbidden) => specifier === forbidden || specifier.startsWith(`${forbidden}/`),
  );
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i += 1) {
    if (source[i] === '\n') line += 1;
  }
  return line;
}

const SPECIFIER_PATTERNS = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

const CLOCK_PATTERNS = [
  { pattern: /\bDate\.now\s*\(/g, detail: 'Date.now()' },
  { pattern: /\bnew\s+Date\s*\(\s*\)/g, detail: 'new Date() with no argument' },
  { pattern: /\bperformance\.now\s*\(/g, detail: 'performance.now()' },
];

/**
 * Violations in one file's source, in source order.
 * @param {{path: string, source: string}} file
 * @returns {Array<{path: string, line: number, rule: string, detail: string}>}
 */
export function findViolations({ path, source }) {
  const found = [];

  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!isForbiddenSpecifier(specifier)) continue;
      found.push({
        path,
        line: lineAt(source, match.index ?? 0),
        rule: 'infrastructure-import',
        detail: specifier,
      });
    }
  }

  for (const { pattern, detail } of CLOCK_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      found.push({
        path,
        line: lineAt(source, match.index ?? 0),
        rule: 'clock-read',
        detail,
      });
    }
  }

  for (const match of source.matchAll(/\bprocess\.env\b/g)) {
    found.push({
      path,
      line: lineAt(source, match.index ?? 0),
      rule: 'environment-read',
      detail: 'process.env',
    });
  }

  return found.sort((a, b) => a.line - b.line);
}

/**
 * Every domain source file under `root`, as absolute paths.
 * @param {string} root
 * @returns {string[]}
 */
export function collectDomainFiles(root) {
  const found = [];
  const walk = (directory) => {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return; // unreadable directory is not this gate's problem
    }
    for (const entry of entries) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!PRUNED_DIRECTORIES.has(entry.name)) walk(full);
        continue;
      }
      const relativePath = toPosix(relative(root, full));
      if (isDomainSourcePath(relativePath)) found.push(full);
    }
  };
  walk(root);
  return found.sort();
}

/* ------------------------------------------------------------------ */
/*  CLI                                                                */
/* ------------------------------------------------------------------ */

function main() {
  const args = process.argv.slice(2);
  const rootIndex = args.indexOf('--root');
  if (rootIndex >= 0 && args[rootIndex + 1] === undefined) {
    console.error('layer gate: --root needs a directory argument');
    return 2;
  }
  const root = resolve(rootIndex >= 0 ? args[rootIndex + 1] : process.cwd());

  const files = collectDomainFiles(root);
  if (files.length === 0) {
    console.log(
      'layer gate: 0 domain source files found — no module has a domain/ layer yet, nothing to check',
    );
    return 0;
  }

  const violations = files.flatMap((file) =>
    findViolations({ path: toPosix(relative(root, file)), source: readFileSync(file, 'utf8') }),
  );
  if (violations.length === 0) {
    console.log(`layer gate: ${files.length} domain source files checked, 0 violations`);
    return 0;
  }

  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}  ${violation.rule}  ${violation.detail}`);
  }
  console.error(
    `\nlayer gate: ${violations.length} violation(s) in ${files.length} domain source files.\n` +
      'The domain layer must not reach infrastructure (ADR-0030): move the call behind a port,\n' +
      'or give the value a parameter instead of reading the clock. See docs/adr/0030-hexagonal-layering-migration.md',
  );
  return 1;
}

const isEntryPoint = resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntryPoint) process.exitCode = main();
