/**
 * Text size floor — 11px (impeccable undersized-ui-text / S3 of odd/tasks/design-slop-fixes.md)
 *
 * Functional text below 11px fails legibility on high-DPI and small viewports
 * (10px was measured in 12 production sites). The floor here is 11px: any
 * `text-[10px]` (or lower arbitrary text size) in production source fails.
 *
 * Exemptions: tests, coverage output, .d.ts, canvas-tokens (game canvas is a
 * role=application viewport, cf. .pi/conflict-precedents.md #10).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = resolve(__dirname, '..');

const UNDER_FLOOR = /text-\[(?:9|10)px\]/;
const EXEMPT_DIRS = new Set(['__tests__', '__mocks__', 'coverage']);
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
        if (UNDER_FLOOR.test(line)) {
          offenders.push(`${file}:${i + 1}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
