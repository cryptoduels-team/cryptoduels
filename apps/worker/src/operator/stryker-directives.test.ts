/**
 * KG-4 gate — Stryker directive parseability (r4: jueces R1 M5 + R2 F1–F5 +
 * R3 F-1..F-5).
 *
 * Real facts about the installed Stryker 10.1.1 instrumenter, all checked in
 * node_modules/@stryker-mutator/instrumenter/dist/src/transformers/
 * directive-bookkeeper.js:46:
 *  - the directive regex is /^Stryker (disable|restore)(?: (next-line))?
 *    ([a-zA-Z, ]+)(?::(.+)?)?/(ans an optional leading single \s), applied
 *    to the comment VALUE of *leading* comments — so it can only match when
 *    the comment VALUE begins (after one optional space) with "Stryker".
 *    Directives on JSDoc body lines (" * Stryker disable X") never match;
 *  - the mutator list is MANDATORY and comma-separated. Its char class
 *    INCLUDES spaces, which is the trap: a space-separated "disable A B"
 *    parses as ONE name "A B" — not a mutator — and Stryker logs
 *    "Unused 'Stryker disable' directive" while suppressing NOTHING;
 *  - `all` is the legal WILDCARD (bookkeeper WILDCARD = 'all');
 *  - comments of every type can carry it, but only as the value's prefix.
 *
 * This gate is deliberately STRICTER than Stryker in the detection direction
 * (it also flags prose that merely looks like a directive — that is the same
 * surface a developer misreads) but mirrors Stryker's anchor for acceptance:
 * the directive must sit at a comment START, comma-separated, named.
 * Mutator catalogue: conservative `name: '...'` extraction from the installed
 * instrumenter's *-mutator.js modules with a two-entry empirical denylist
 * ('require', 'symbol' are module-internal identifiers the naive regex also
 * matches — jueces R1 M5).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WORKER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'); // src/operator → apps/worker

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

/**
 * Finds directive-shaped text on COMMENT-START positions only (mirrors
 * bookkeeper's ^anchor on comment values): `// Stryker ...` or a block
 * comment whose first content token is `Stryker ...`. A directive on line 2+
 * of a block comment (JSDoc body) is inert under Stryker — it is collected
 * here as an advisory problem so the author fixes the form, but is reported
 * distinctly.
 */
function findDirectives(src: string): Array<{ line: number; text: string; inertForm: boolean }> {
  const out: Array<{ line: number; text: string; inertForm: boolean }> = [];
  const lineRe =
    /(?:^|[^:\w])\/\/\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]*)(?::(.+))?/;
  const blockOpenRe =
    /\/\*\s?\*?(?:!)?\s*Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]*)(?::(.+))?/;
  const advisoryRe = /^\s*\*\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]*)/;
  const lines = src.split('\n');
  for (const [i, line] of lines.entries()) {
    const lineMatch = lineRe.exec(line);
    if (lineMatch) {
      out.push({ line: i + 1, text: lineMatch[0], inertForm: false });
      continue;
    }
    const blockMatch = blockOpenRe.exec(line);
    if (blockMatch) {
      out.push({ line: i + 1, text: blockMatch[0], inertForm: false });
      continue;
    }
    const advisory = advisoryRe.exec(line);
    if (advisory) {
      out.push({ line: i + 1, text: advisory[0], inertForm: true }); // JSDoc body: Stryker never parses it
    }
  }
  return out;
}

describe('KG-4: Stryker directives in the mutate list parse (comma-separated, named)', () => {
  it('comment-start directives name verified mutators; JSDoc-body directives are flagged as inert; bare forms fail', () => {
    const problems: string[] = [];
    const KNOWN = new Set([...installedMutatorNames(), 'all']);
    expect(KNOWN.has('conditionalexpression')).toBe(true);
    expect(KNOWN.has('equalityoperator')).toBe(true);
    for (const rel of mutateList()) {
      const src = readFileSync(join(WORKER_ROOT, rel), 'utf8');
      for (const { line, text, inertForm } of findDirectives(src)) {
        const where = `${rel}:${line}`;
        if (inertForm) {
          problems.push(
            `${where} directive on a JSDoc body line — Stryker anchors on the comment VALUE start, so this suppresses nothing ("${text.slice(0, 60)}...") (KG-4)`,
          );
          continue;
        }
        const rest = text.replace(/^.*?Stryker (?:disable|restore)(?: (next-line))? ?/, '');
        const tokens = (rest.match(/[a-zA-Z, ]+/)?.[0] ?? '')
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        if (tokens.length === 0) {
          problems.push(`${where} bare directive without a mutator list suppresses nothing (KG-4)`);
          continue;
        }
        for (const name of tokens) {
          if (name.includes(' ')) {
            problems.push(
              `${where} space-separated mutator list "${name}" — Stryker captures it as ONE unknown name and the directive suppresses nothing (the KG-4 bug class)`,
            );
          } else if (!KNOWN.has(name)) {
            problems.push(`${where} unknown mutator "${name}" (KG-4)`);
          }
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
