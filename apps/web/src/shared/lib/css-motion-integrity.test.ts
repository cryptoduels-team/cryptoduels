/**
 * CSS variable integrity for the motion layer.
 *
 * Two failures this guards against, both of which happened in this repository:
 *
 * 1. A variable that is referenced but no longer defined. Removing `--ease-apple`,
 *    `--ease-interactive` and the two hover durations from `base.css` left four
 *    dangling references in `globals.css` — including `.press-feedback`, the class
 *    every button carries. The declaration is silently dropped by the browser, so
 *    the press feedback simply stopped transitioning and nothing failed.
 * 2. A motion variable that is defined but not part of the contract. A second
 *    scale is how this module got three competing contracts in the first place.
 *
 * Reading every CSS file under `app/` is deliberate: the parity test next to the
 * token module only reads `base.css`, so it cannot see a dangling reference that
 * lives somewhere else.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { motionCssVars } from './motion-tokens';

// Vitest runs with cwd = apps/web (see the package test script).
const APP_DIR = resolve(process.cwd(), 'app');

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

const files = cssFiles(APP_DIR).map((path) => ({
  path,
  source: readFileSync(path, 'utf8'),
}));

/** Declared as `--name: value;` anywhere in the CSS layer. */
const defined = new Set<string>();
/** Referenced as `var(--name)`. */
const referenced = new Map<string, string[]>();

for (const { path, source } of files) {
  for (const match of source.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gim)) defined.add(match[1]);
  for (const match of source.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) {
    const name = match[1];
    const where = referenced.get(name) ?? [];
    where.push(path.replace(APP_DIR, 'app'));
    referenced.set(name, where);
  }
}

describe('CSS custom properties', () => {
  it('reads the CSS layer it claims to read', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(defined.has('--motion-enter')).toBe(true);
  });

  it('every referenced variable is defined somewhere', () => {
    const dangling = [...referenced.entries()]
      .filter(([name]) => !defined.has(name))
      .map(([name, where]) => `${name} referenced in ${[...new Set(where)].join(', ')}`);
    expect(dangling).toEqual([]);
  });

  it('no CSS declaration writes its own timing', () => {
    // The TS side has had this rule since the discipline test was written; the CSS
    // side never did, which is how a 100 ms bezier and a 3 s ease-in-out loop
    // survived in globals.css after the contract landed.
    const allowed = new Set([
      // The reduced-motion kill rules: a value this small is the absence of motion.
      '0.01ms',
      // Gameplay loops: the coin and the dice tumble for as long as the duel takes,
      // and their timing is gameplay, not interface (MOTION.md §4).
      '0.4s',
      '0.6s',
      // Landing-only ambient glow; the landing is out of the contract (MOTION.md §6).
      '3s',
    ]);
    const offenders: string[] = [];
    for (const { path, source } of files) {
      for (const match of source.matchAll(
        /(?:^|\s)(?:animation|transition)(?:-duration)?\s*:[^;]*?(\d*\.?\d+(?:ms|s))\b/g,
      )) {
        const value = match[1];
        if (allowed.has(value)) continue;
        // A declaration that pulls its timing from a token is exactly what we want.
        if (/var\(--motion-/.test(match[0])) continue;
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${path.replace(APP_DIR, 'app')}:${line} — ${value}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('declares no motion variable outside the contract', () => {
    // The contract owns these names; a new `--motion-*` or `--ease-*` is a second
    // scale unless it is added to motion-tokens.ts and this list together.
    const contract = new Set<string>(motionCssVars);
    const declared = [...defined].filter((n) => n.startsWith('--motion') || n.startsWith('--ease'));
    expect(declared.filter((n) => !contract.has(n))).toEqual([]);
  });
});
