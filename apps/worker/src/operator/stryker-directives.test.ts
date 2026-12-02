/**
 * KG-4 gate — Stryker directive parseability.
 *
 * The directive-bookkeeper (Stryker 10 instrumenter) parses the mutator list
 * by SPLITTING ON COMMAS: `// Stryker disable ConditionalExpression
 * EqualityOperator` (space-separated) parses as ONE mutator name that does
 * not exist — the directive becomes silently inert (only an instrumenter
 * WARN in the log). That exact bug shipped a "scoped" suppression comment
 * that scoped nothing (JD r2 of the KG-followups cycle), so the gate here is
 * mechanical: every `Stryker disable/restore` directive in the mutate list
 * must name real Stryker mutators, comma-separated when plural, or use the
 * `all` wildcard.
 *
 * The authoritative mutator list is imported from @stryker-mutator/api-core;
 * anything unknown fails, so a new Stryker version that renames a mutator
 * spins the gate too (intentional: re-check the comments).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WORKER_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'); // src/operator → apps/worker

/**
 * The mutator catalogue, read from the installed instrumenter's exports
 * (each mutator module exports `name: '...'`). Avoids a hard-coded list that
 * would drift when Stryker renames a mutator — a renamed mutator makes old
 * directives inert, which is exactly the bug this gate exists for.
 */
function installedMutatorNames(): Set<string> {
  // The mutator catalogue of the INSTALLED @stryker-mutator/instrumenter.
  // resolvePackage keeps this independent of the pnpm hoisting layout.
  const pkg = createRequire(import.meta.url).resolve('@stryker-mutator/instrumenter/package.json');
  const dir = join(dirname(pkg), 'dist', 'src', 'mutators');
  const names = new Set<string>();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('-mutator.js')) continue;
    const src = readFileSync(join(dir, file), 'utf8');
    for (const m of src.matchAll(/name: '(\w+)'/g)) names.add(m[1].toLowerCase());
  }
  return names;
}

function mutateList(): string[] {
  const cfg = JSON.parse(readFileSync(join(WORKER_ROOT, 'stryker.config.json'), 'utf8'));
  return cfg.mutate as string[];
}

const RE = /\/\/\s*Stryker (disable|restore)((?: next-line)?)(?: ([a-zA-Z0-9, ]+))?(?::(.+))?/g;
const KNOWN = new Set([...installedMutatorNames(), 'all']);

describe('KG-4: Stryker directives in the mutate list parse (comma-separated mutators)', () => {
  it('every directive names only known mutators, comma-separated', () => {
    const problems: string[] = [];
    for (const rel of mutateList()) {
      const abs = resolve(WORKER_ROOT, rel);
      const src = readFileSync(abs, 'utf8');
      const lines = src.split('\n');
      for (const [i, line] of lines.entries()) {
        RE.lastIndex = 0;
        const m = RE.exec(line);
        if (!m) continue;
        const [, directive, scope, mutatorsRaw] = m;
        if (!mutatorsRaw?.trim()) {
          if (scope === ' next-line') continue; // next-line all is implicit
          problems.push(`${rel}:${i + 1} ${directive} without mutator list`);
          continue;
        }
        const names = mutatorsRaw.split(',').map((x) => x.trim().toLowerCase());
        for (const name of names) {
          if (!KNOWN.has(name)) {
            problems.push(
              `${rel}:${i + 1} unknown mutator "${name}" (Stryker parses COMMAs, spaces are one broken name — KG-4)`,
            );
          }
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
});
