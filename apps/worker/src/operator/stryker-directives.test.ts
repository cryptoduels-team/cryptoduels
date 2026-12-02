/**
 * KG-4 gate — Stryker directive parseability (final: jueces R1 M5 → R4).
 *
 * The installed Stryker 10.1.1 instrumenter matches directive-shaped text in
 * the comment VALUE of leading comments with (verbatim,
 * node_modules/@stryker-mutator/instrumenter/dist/src/transformers/
 * directive-bookkeeper.js:46):
 *
 *   /^\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+)(?::(.+)?)?/
 *
 * Consequences this gate models:
 *  - a directive whose comment value does not BEGIN (after one optional
 *    space) with "Stryker" matches NOTHING: `/** Stryker disable X`, `/*!
 *    ...`, `/// Stryker`, and line-2+ JSDoc bodies all suppress NOTHING
 *    (Stryker may not even log a warning for `///`);
 *  - the mutator list is MANDATORY: a bare "Stryker disable" suppresses
 *    nothing;
 *  - the list class includes spaces: "disable A B" parses as ONE name
 *    "A B" — not a mutator — so nothing is suppressed (warn only);
 *  - `all` is the legal WILDCARD (bookkeeper WILDCARD = 'all').
 *
 * The gate reconstructs each comment value and applies the bookkeeper regex
 * verbatim; everything it would NOT match is routed to an explicit inert
 * failure so an author is never left believing a suppression exists. The
 * mutator catalogue is extracted conservatively from the installed
 * instrumenter's *-mutator.js modules (`name: '...'`) with a two-entry
 * empirical denylist ('require', 'symbol' also match the naive shape inside
 * those modules — jueces R1 M5).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WORKER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'); // src/operator → apps/worker

/** Verbatim from the installed bookkeeper (source of truth for the shape). */
const BOOKKEEPER_RE = /^\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+)(?::(.+)?)?/;

function installedMutatorNames(): Set<string> {
  const pkg = createRequire(import.meta.url).resolve('@stryker-mutator/instrumenter/package.json');
  const dir = join(dirname(pkg), 'dist', 'src', 'mutators');
  const names = new Set<string>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('-mutator.js')) continue;
    const src = readFileSync(join(dir, file), 'utf8');
    for (const m of src.matchAll(/\bname: '(\w+)'/g)) names.add(m[1].toLowerCase());
  }
  for (const leak of ['require', 'symbol']) names.delete(leak);
  return names;
}

function mutateList(): string[] {
  const cfg = JSON.parse(readFileSync(join(WORKER_ROOT, 'stryker.config.json'), 'utf8'));
  return cfg.mutate as string[];
}

type Finding = { line: number; kind: 'inert' | 'unknown' | 'space-joined'; detail: string };

/**
 * Reconstructs every comment's VALUE (what babel hands the bookkeeper) per
 * line and applies BOOKKEEPER_RE verbatim. Values not matching Stryker at
 * all are inert failures — never silent.
 */
function auditComments(src: string): Finding[] {
  const findings: Finding[] = [];
  const lines = src.split('\n');
  for (const [i, line] of lines.entries()) {
    const trimmed = line.trim();
    if (!trimmed.includes('Stryker')) continue;
    // Reconstruct the comment value the way babel would for the shapes that
    // matter: line comments and single-line blocks (multi-line bodies are
    // covered because each JSDoc body line carries its `* ` prefix, which
    // BOOKKEEPER_RE rejects — routed below by the called-out forms first).
    let value: string | null = null;
    if (trimmed.startsWith('///')) {
      value = `/ ${trimmed.slice(3).trim()}`; // babel keeps the third slash: value begins '/' → inert
    } else if (trimmed.startsWith('/**')) {
      value = `* ${trimmed.slice(3).trim()}`; // value begins '*' → inert
    } else if (trimmed.startsWith('/*!')) {
      value = `! ${trimmed.slice(3).trim()}`; // value begins '!' → inert
    } else if (trimmed.startsWith('/*')) {
      value = trimmed.slice(2).trim(); // value begins with the content
    } else if (trimmed.startsWith('//')) {
      value = trimmed.slice(2).replace(/^\s/, ''); // one optional leading space, per \s?
    } else if (/^\*\s?Stryker/.test(trimmed)) {
      value = trimmed; // JSDoc body line, value starts with '*' → inert
    } else {
      continue; // prose references to Stryker are not directives
    }
    if (value === null) continue;
    if (!BOOKKEEPER_RE.test(value)) {
      findings.push({
        line: i + 1,
        kind: 'inert',
        detail: `comment value "${value.slice(0, 60)}" does not match the bookkeeper regex — Stryker parses NOTHING here (may not even warn)`,
      });
      continue;
    }
    const list = BOOKKEEPER_RE.exec(value)?.[3] ?? '';
    const tokens = list
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length === 0) {
      findings.push({
        line: i + 1,
        kind: 'inert',
        detail: 'bare directive without a mutator list suppresses nothing',
      });
      continue;
    }
    for (const name of tokens) {
      if (name.includes(' ')) {
        findings.push({
          line: i + 1,
          kind: 'space-joined',
          detail: `"${name}" — Stryker captures it as ONE unknown name; nothing is suppressed`,
        });
      } else if (!KNOWN_CACHE.has(name)) {
        findings.push({
          line: i + 1,
          kind: 'unknown',
          detail: `"${name}" is not a mutator of the installed instrumenter`,
        });
      }
    }
  }
  return findings;
}

let KNOWN_CACHE: Set<string>;

describe('KG-4: Stryker directives in the mutate list are parseable and suppress-bearing', () => {
  it('every directive matches the bookkeeper regex at the comment value, with named mutators', () => {
    KNOWN_CACHE = new Set([...installedMutatorNames(), 'all']);
    expect(KNOWN_CACHE.has('conditionalexpression')).toBe(true);
    expect(KNOWN_CACHE.has('equalityoperator')).toBe(true);
    const problems: string[] = [];
    for (const rel of mutateList()) {
      const src = readFileSync(join(WORKER_ROOT, rel), 'utf8');
      for (const f of auditComments(src)) {
        const label =
          f.kind === 'inert'
            ? 'inert directive'
            : f.kind === 'space-joined'
              ? 'space-joined mutator list'
              : 'unknown mutator';
        problems.push(`${rel}:${f.line} ${label} — ${f.detail} (KG-4)`);
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
