/**
 * Accent surface pairing guards (PR #1773 R3) — the token pins in
 * accent-contrast.test.ts only see base.css; they cannot see a JSX element
 * pairing `bg-accent-dark` with `text-accent-foreground`. That pairing computes
 * 4.06:1 (sub-AA 4.5:1 for text) — it was moved off in R1 (done states,
 * ResultState press). This scan blocks any reintroduction.
 *
 * Whole-file scan, not per-line: this repo writes classNames one-per-line in
 * cn() argument arrays (ResultState, WithdrawPage), so the defect lives on two
 * lines of one call. The span class may cross newlines, commas and parens but
 * cannot traverse `}:;=<>&` or `<>` — so it cannot jump between JSX elements
 * or template expressions; every match is one cn() call on one element.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = resolve(__dirname, '..');
const PAIR =
  /bg-accent-dark[\w"',\s()-]*text-accent-foreground|text-accent-foreground[\w"',\s()-]*bg-accent-dark/;
const EXEMPT_FILES = /\.test\./;

function scan(content: string): boolean {
  return PAIR.test(content);
}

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
  it('AF-P.0 — the scanner detects the defect shapes (seen failing)', () => {
    expect(scan("className={cn(\n  'bg-accent-dark',\n  'text-accent-foreground',\n)}")).toBe(true);
    expect(scan("cn('bg-accent-dark', 'text-accent-foreground')")).toBe(true);
    expect(scan('className="bg-accent-dark text-accent-foreground"')).toBe(true);
    // Non-defects the span must not cross: sibling elements and ternaries.
    expect(scan('<div className="bg-accent-dark" /><span>text-accent-foreground</span>')).toBe(
      false,
    );
    expect(scan("cond ? 'bg-accent-dark' : 'text-accent-foreground'")).toBe(false);
  });

  it('AF-P.1 — no element pairs bg-accent-dark with text-accent-foreground', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC_ROOT)) {
      if (scan(readFileSync(file, 'utf-8'))) offenders.push(file);
    }
    // ink-on-accent-dark = 4.06:1 < 4.5:1 text AA (see accent-contrast AF.3);
    // text on that surface must move to bg-accent (6.02:1) or use accent-hover.
    expect(offenders).toEqual([]);
  });
});
