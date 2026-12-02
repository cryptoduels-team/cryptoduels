/**
 * KG-4 gate — Stryker directive parseability (r3: jueces R1 M5 + jueces R2
 * F1–F4).
 *
 * The directive-bookkeeper of the installed Stryker 10.1.1 instrumenter
 * (node_modules/@stryker-mutator/instrumenter/dist/src/transformers/
 * directive-bookkeeper.js:44) matches directive-shaped text in comment
 * values of EVERY comment type (line and block, including JSDoc bodies) with
 * /^Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+)/ — the mutator
 * list is MANDATORY, COMMA-separated, and its class INCLUDES spaces. That
 * class is exactly the trap: a space-separated "disable A B" parses as ONE
 * name "A B" which is not a mutator → the directive is silently inert (the
 * bug that shipped a scoped-looking suppression that scoped nothing, JD r2
 * of KG-followups).
 *
 * This gate mirrors those rules exactly:
 *  - directive-shaped text found in (stripped) comments of mutate-list files
 *    must name verified mutators, comma-separated;
 *  - any token containing a space fails ("A B" is one inert name);
 *  - `all` is the legal WILDCARD (bookkeeper: WILDCARD = 'all');
 *  - the mutator catalogue comes from the installed instrumenter's
 *    *-mutator.js modules (`name: '...'` at a class/export boundary), minus
 *    the known module-internal leaks ('require', 'symbol') — figured
 *    empirically from the installed build, jueces R1 M5.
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
  // Module-internal identifiers captured by the same 'name:' shape (empirical
  // — not a parsing guarantee; add to this list if a new leak appears).
  for (const leak of ['require', 'symbol']) names.delete(leak);
  return names;
}

function mutateList(): string[] {
  const cfg = JSON.parse(readFileSync(join(WORKER_ROOT, 'stryker.config.json'), 'utf8'));
  return cfg.mutate as string[];
}

/** Strips block comments' delimiters so JSDoc bodies are scanned as text. */
function stripBlockDelimiters(src: string): string {
  return src.replaceAll('/\\*', '\n/*STRIPPED*/\n').replaceAll('*/', '\n/*STRIPPED*/\n');
}

// Stryker's own class for the mutator list: letters, commas, and SPACES.
const RE = /(?:\/\/|\/\*)?\s*Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+)/g;
const WILDCARD = 'all';

describe('KG-4: Stryker directives in the mutate list parse (comma-separated, named)', () => {
  it('every directive names only verified mutators; space-joined, bare and all-wildcard forms handled', () => {
    const problems: string[] = [];
    const KNOWN = new Set([...installedMutatorNames(), WILDCARD]);
    // Sanity on the catalogue: the mutators used in this repo must be there,
    // so a broken extraction fails here and not silently.
    expect(KNOWN.has('conditionalexpression')).toBe(true);
    expect(KNOWN.has('equalityoperator')).toBe(true);
    for (const rel of mutateList()) {
      const abs = join(WORKER_ROOT, rel);
      const src = stripBlockDelimiters(readFileSync(abs, 'utf8'));
      const lines = src.split('\n');
      for (const [i, line] of lines.entries()) {
        RE.lastIndex = 0;
        const m = RE.exec(line);
        if (!m) continue;
        const [, directive, , listRaw] = m;
        // Stryker's own class is mandatory: an absent list means the directive
        // shape captured nothing — inert in Stryker too (jueces R2 F#5).
        if (!listRaw?.trim()) {
          problems.push(
            `${rel}:${i + 1} ${directive} without a mutator list — inert under the bookkeeper's mandatory-list rule (KG-4)`,
          );
          continue;
        }
        // The class includes spaces: a space inside the captured list means
        // the developer wrote Stryker a name IT would parse as ONE unknown
        // token. Stryker only splits on commas.
        const tokens = listRaw
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean);
        for (const name of tokens) {
          if (name.includes(' ')) {
            problems.push(
              `${rel}:${i + 1} space-separated mutator list "${name}" — Stryker captures it as ONE unknown name and the directive stays silently inert (the KG-4 bug class)`,
            );
          } else if (!KNOWN.has(name)) {
            problems.push(`${rel}:${i + 1} unknown mutator "${name}" (KG-4)`);
          }
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
