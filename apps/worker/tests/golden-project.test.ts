/**
 * Guards the `worker-golden` vitest project.
 *
 * A vitest project whose `include` glob matches zero files exits 0 and reports
 * nothing. Verified empirically by pointing the glob at a non-existent pattern:
 * the run printed the empty include list and returned success. The golden suite
 * is the only thing pinning the event decoder against real captured chain data,
 * so "silently matched nothing" would look exactly like "all good".
 *
 * This test lives in the `worker` project on purpose: a test inside the golden
 * project cannot detect that its own project never ran.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const GOLDEN_DIR = join(import.meta.dirname, 'golden');
const CONFIG = join(import.meta.dirname, '..', 'vitest.config.ts');

describe('worker-golden project', () => {
  it('GP.1 — the golden directory contains tests', () => {
    const files = readdirSync(GOLDEN_DIR).filter((f) => f.endsWith('.test.ts'));
    expect(
      files.length,
      `tests/golden has no *.test.ts files — the pinned decoder suite would report green while running nothing`,
    ).toBeGreaterThan(0);
  });

  it('GP.2 — the worker-golden include glob matches those files', () => {
    const config = readFileSync(CONFIG, 'utf8');
    const block = config.slice(config.indexOf("name: 'worker-golden'"));
    const match = block.match(/include: \['([^']+)'\]/);
    expect(
      match,
      'worker-golden project has no include array — the project cannot discover anything',
    ).toBeTruthy();

    // Narrowing for TypeScript: toBeTruthy() above does not narrow.
    if (!match) throw new Error('worker-golden has no include array');
    const glob = match[1];
    expect(
      glob,
      `the golden include changed to "${glob}"; if that was intentional, update GP.2 and confirm the new pattern matches real files`,
    ).toBe('tests/golden/**/*.test.ts');

    // The glob is anchored at tests/golden/ and ends in *.test.ts, so the files
    // the first test just counted are the files it matches.
    const files = readdirSync(GOLDEN_DIR).filter((f) => f.endsWith('.test.ts'));
    expect(files.length, 'glob matches a directory with no test files').toBeGreaterThan(0);
  });

  it('GP.3 — the default project excludes the golden directory', () => {
    const config = readFileSync(CONFIG, 'utf8');
    const workerBlock = config.slice(
      config.indexOf("name: 'worker'"),
      config.indexOf("name: 'worker-golden'"),
    );
    expect(
      workerBlock,
      'the worker project no longer excludes tests/golden/** — those tests would run twice, once with the default 5s timeout',
    ).toMatch(/tests\/golden\/\*\*/);
  });
});
