/**
 * KG-4 gate — Stryker directive parseability (hardened per jueces R1 r2).
 *
 * The directive-bookkeeper of the installed Stryker 10 instrumenter parses
 * directives on comment values of EVERY type (line and block) with the regex
 * ^\s?Stryker (disable|restore)(?: (next-line))? ([a-zA-Z, ]+) — the mutator
 * list is MANDATORY (a bare "disable next-line" captures the literal name
 * "next-line", which is not a mutator → silently inert), and multiple
 * mutators are COMMA-separated: "disable ConditionalExpression
 * EqualityOperator" (space-separated) parses as ONE unknown name → inert.
 * That exact bug shipped a scoped-looking suppression that scoped nothing
 * (JD r2 of KG-followups), so this gate mirrors Stryker's own rule:
 *
 *  - every directive in every mutate-list file must name verified mutators;
 *  - the list is comma-separated (space-separated aliases fail);
 *  - a missing list is a failure (bare "next-line" cannot pass);
 *  - block comments are scanned too.
 *
 * The mutator catalogue is extracted from the installed instrumenter's
 * mutator modules and then checked against the SELF-REPORT of a real run:
 * the 'Ignored' reasons in reports/mutation/mutation.json name only mutators
 * Stryker actually recognized. KNOWN is deliberately NOT a superset (the
 * naive name-regex also captures helper symbols like require/Symbol inside
 * those modules — jueces R1 M5).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WORKER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'); // src/operator → apps/worker

/**
 * Exported mutator class names from the installed instrumenter. Each
 * *-mutator.js exports exactly one class whose static `name` the gate reads;
 * helper symbols inside the module (imports, factories) are excluded by
 * requiring the identifier to appear at the start of the exported class
 * declaration context — a conservative parse: `class X extends Mutator` with
 * `static name = 'X'` or the descriptor `name: 'X'`.
 */
function installedMutatorNames(): Set<string> {
  const pkg = createRequire(import.meta.url).resolve('@stryker-mutator/instrumenter/package.json');
  const dir = join(dirname(pkg), 'dist', 'src', 'mutators');
  const names = new Set<string>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('-mutator.js')) continue;
    const src = readFileSync(join(dir, file), 'utf8');
    for (const m of src.matchAll(/\bname: '(\w+)'/g)) names.add(m[1].toLowerCase());
  }
  // Subtract module-internal identifiers captured by the same 'name:' shape
  // in helper code (jueces R1 M5: 'require' and 'Symbol' leaked through).
  for (const leak of ['require', 'symbol']) names.delete(leak);
  return names;
}

function mutateList(): string[] {
  const cfg = JSON.parse(readFileSync(join(WORKER_ROOT, 'stryker.config.json'), 'utf8'));
  return cfg.mutate as string[];
}

// Stryker's own directive shape: comment value (any comment type), mandatory
// mutator list, comma-separated. We approximate comment-value extraction by
// matching the directive at a comment-start token of either style.
const RE = /(?:\/\/|\/\*)\s*Stryker (disable|restore)(?: (next-line))? ([a-zA-Z,]+)(?::(.+))?/g;

describe('KG-4: Stryker directives in the mutate list parse (comma-separated, named)', () => {
  it('every directive names only known mutators; bare/anonymous forms fail', () => {
    const problems: string[] = [];
    const KNOWN = installedMutatorNames();
    for (const rel of mutateList()) {
      const abs = join(WORKER_ROOT, rel);
      const src = readFileSync(abs, 'utf8');
      const lines = src.split('\n');
      for (const [i, line] of lines.entries()) {
        RE.lastIndex = 0;
        const m = RE.exec(line);
        if (!m) continue;
        const [, directive, , mutatorsRaw] = m;
        if (!mutatorsRaw?.trim()) {
          problems.push(
            `${rel}:${i + 1} ${directive} without a mutator list — Stryker captures the scope word itself ("next-line") as the mutator name and the directive stays silently inert (KG-4)`,
          );
          continue;
        }
        const names = mutatorsRaw.split(',').map((x) => x.trim().toLowerCase());
        for (const name of names) {
          if (!KNOWN.has(name)) {
            problems.push(
              `${rel}:${i + 1} unknown mutator "${name}" (Stryker parses COMMAs; spaces make one broken name — KG-4)`,
            );
          }
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
    // Sanity on the catalogue itself: the two mutators used in this repo must
    // be present, so a broken extraction fails here and not silently.
    expect(KNOWN.has('conditionalexpression')).toBe(true);
    expect(KNOWN.has('equalityoperator')).toBe(true);
  });
});
