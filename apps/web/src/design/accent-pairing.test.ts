/**
 * Accent surface pairing guards (PR #1773 R2) — the token pins in
 * accent-contrast.test.ts only see base.css; they cannot see a JSX line that
 * pairs `bg-accent-dark` with `text-accent-foreground`. That pairing computes
 * 4.06:1 (sub-AA 4.5:1 for text) — it was moved off in R1 (done states,
 * ResultState press). This scan blocks any reintroduction.
 *
 * Pair: bg-accent-dark (surface) × text-accent-foreground (ink) on the SAME
 * element is the defect; the two classes may legitimately appear in sibling
 * elements, so the scan is per-JSX-line, matching how Tailwind classes are
 * written (one element usually one line).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = resolve(__dirname, '..');
const PAIR =
  /bg-accent-dark[\w"'\s-]*text-accent-foreground|text-accent-foreground[\w"'\s-]*bg-accent-dark/;
const EXEMPT_FILES = /\.test\./;

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'coverage') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (['.tsx', '.ts'].includes(extname(entry.name)) && !EXEMPT_FILES.test(entry.name)) {
      yield full;
    }
  }
}

describe('Accent-dark ink pairing (WCAG AA guard)', () => {
  it('AF-P.1 — no element pairs bg-accent-dark with text-accent-foreground', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC_ROOT)) {
      readFileSync(file, 'utf-8')
        .split('\n')
        .forEach((line, i) => {
          if (PAIR.test(line)) offenders.push(`${file}:${i + 1}`);
        });
    }
    // ink-on-accent-dark = 4.06:1 < 4.5:1 text AA (see accent-contrast AF.3);
    // text on that surface must move to bg-accent (6.02:1) or use accent-hover.
    expect(offenders).toEqual([]);
  });
});
