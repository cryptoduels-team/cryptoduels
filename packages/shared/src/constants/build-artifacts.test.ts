/**
 * Findings #3 and #4 — Build artifacts + viem dependency.
 *
 * Finding #3: 7 compiled .js/.d.ts/.js.map files committed in packages/shared/src/constants/.
 * Finding #4: `viem` import in addresses.ts without dependency in package.json.
 *
 * Desired behaviour:
 *   - .gitignore MUST exclude packages/shared/src/ compiled files
 *   - packages/shared/package.json MUST list viem as a dependency
 */

import { describe, expect, it, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../../../..');

describe('build artifacts excluded from git', () => {
  const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf-8');

  const patterns = [
    { glob: 'packages/shared/src/**/*.js', desc: '*.js' },
    { glob: 'packages/shared/src/**/*.d.ts', desc: '*.d.ts' },
    { glob: 'packages/shared/src/**/*.js.map', desc: '*.js.map' },
  ] as const;

  test.each(patterns)('gitignore excludes $desc', ({ glob }) => {
    expect(gitignore.includes(glob)).toBe(true);
  });
});

describe('viem dependency in shared package', () => {
  const pkg = JSON.parse(
    readFileSync(resolve(ROOT, 'packages/shared/package.json'), 'utf-8'),
  ) as { dependencies?: Record<string, string> };

  it('viem is listed in dependencies', () => {
    // addresses.ts imports `import type { Address } from 'viem'`
    // This MUST be a declared dependency to avoid breakage if package is published
    expect(pkg.dependencies).toHaveProperty('viem');
  });

  it('viem version is semver-compatible', () => {
    const viemVersion = pkg.dependencies?.viem;
    expect(viemVersion).toBeDefined();
    // Should be a valid semver range (e.g., "^2.0.0", "~2.14.0")
    expect(viemVersion).toMatch(/^[\^~]?[\d]+\./);
  });
});
