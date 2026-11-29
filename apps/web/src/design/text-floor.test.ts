/**
 * Text size floor — 11px (impeccable undersized-ui-text / S3 of odd/tasks/design-slop-fixes.md)
 *
 * Functional text below 11px fails legibility on high-DPI and small viewports
 * (10px was measured in 12 production sites). The floor here is 11px: any
 * text-[Npx|Nrem] arbitrary size under 11px in production source fails.
 *
 * Exemptions: tests, stories, coverage output, .d.ts — design fixtures
 * legitimately probe small text. No dir-level exemptions beyond coverage:
 * game-canvas DOM labels stay under the floor (conflict-precedents #10 covers
 * the runtime canvas viewport, not source labels).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = resolve(__dirname, '..');

const UNDER_FLOOR = /text-\[\d+(?:\.\d+)?(?:rem|px)(?:\/[^"]*)?\]/;
const PX_REM_FLOOR_PX = 11;

function underFloor(match: string): boolean {
  const slash = match.indexOf('/');
  const core = slash === -1 ? match.slice(6, -1) : match.slice(6, slash);
  const value = parseFloat(core);
  const px = core.endsWith('rem') ? value * 16 : value;
  return px < PX_REM_FLOOR_PX;
}
const EXEMPT_DIRS = new Set(['coverage']);
const EXEMPT_FILES = /\.test\.|\.stories\.|\.d\.ts$/;

function* walk(dir: string): Generator<string> {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXEMPT_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (['.tsx', '.ts'].includes(extname(entry.name)) && !EXEMPT_FILES.test(entry.name)) {
      yield full;
    }
  }
}

describe('Text size floor (11px)', () => {
  it('TF.1 — no production source uses text sizes under 11px', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC_ROOT)) {
      const lines = readFileSync(file, 'utf-8').split('\n');
      lines.forEach((line, i) => {
        const match = UNDER_FLOOR.exec(line);
        if (match && underFloor(match[0])) {
          offenders.push(`${file}:${i + 1}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
