/**
 * width-guard.test.ts — the duel screens must not set a wide fixed width.
 *
 * A `w-[1280px]` on a container is invisible on a desktop and breaks the page
 * on a phone: the container is wider than the viewport, so the whole screen
 * scrolls sideways. The duel screens are the ones that matter most here, since
 * frame 18 of the design is the same screen at 390 px and the app has to serve
 * it without a horizontal scrollbar.
 *
 * The rule: any width of 200 px or more needs `max-w` rather than `w`. Small
 * widths - icon boxes, markers, avatars - are fine as they are.
 */

import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { globSync } from 'glob';
import { describe, expect, it } from 'vitest';

const DUELS_UI = resolve(__dirname);

/** Anything narrower than this is a component-sized box, not a container. */
const CONTAINER_MIN_PX = 200;

function productionFiles(): string[] {
  return globSync('*.tsx', {
    cwd: DUELS_UI,
    absolute: true,
    ignore: ['**/*.test.tsx'],
  });
}

interface Offender {
  file: string;
  width: number;
}

/**
 * Finds `w-[Npx]` declarations with N >= threshold that are not already capped.
 * `max-w-[...]` and a breakpoint prefix (`lg:w-[...]`) are both acceptable,
 * because neither forces the layout wider than the viewport at phone sizes.
 */
function findUncappedWidths(source: string, file: string): Offender[] {
  const offenders: Offender[] = [];

  for (const match of source.matchAll(/([a-z-]*:)?\bw-\[(\d+)px\]/g)) {
    const [whole, prefix = '', raw] = match;
    const width = Number(raw);
    if (width < CONTAINER_MIN_PX) continue;
    if (prefix) continue;

    // Reject `max-w-[...]` matches: the regex can start mid-token at the `w-`.
    const index = match.index ?? 0;
    const before = source.slice(Math.max(0, index - 4), index);
    if (before.endsWith('max-')) continue;

    offenders.push({ file, width });
    expect(whole).toBeDefined();
  }

  return offenders;
}

describe('duel screens — no uncapped container widths', () => {
  it('WG.1 — every wide width is a max-width, so a phone never scrolls sideways', () => {
    const offenders = productionFiles().flatMap((path) =>
      findUncappedWidths(readFileSync(path, 'utf8'), basename(path)),
    );

    expect(offenders).toEqual([]);
  });
});
