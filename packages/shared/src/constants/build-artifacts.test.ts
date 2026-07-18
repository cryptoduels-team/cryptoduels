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

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../../../..');

describe('Finding #3 — build artifacts excluded from git', () => {
  const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf-8');

  it('FINDING-3.1 — .gitignore excludes *.js in packages/shared/src/', () => {
    // Build artifacts (*.js) should not be tracked in packages/shared/src/
    const hasJsPattern =
      gitignore.includes('packages/shared/src/**/*.js') ||
      gitignore.includes('packages/shared/src/**/*');
    expect(hasJsPattern).toBe(true);
  });

  it('FINDING-3.2 — .gitignore excludes *.d.ts in packages/shared/src/', () => {
    // Type declaration files (*.d.ts) should not be tracked
    const hasDtsPattern =
      gitignore.includes('packages/shared/src/**/*.d.ts') ||
      gitignore.includes('packages/shared/src/**/*');
    expect(hasDtsPattern).toBe(true);
  });

  it('FINDING-3.3 — .gitignore excludes *.js.map in packages/shared/src/', () => {
    // Source maps (*.js.map) should not be tracked
    const hasMapPattern =
      gitignore.includes('packages/shared/src/**/*.js.map') ||
      gitignore.includes('packages/shared/src/**/*');
    expect(hasMapPattern).toBe(true);
  });
});

describe('Finding #4 — viem dependency in shared package', () => {
  const pkg = JSON.parse(
    readFileSync(resolve(ROOT, 'packages/shared/package.json'), 'utf-8'),
  );

  it('FINDING-4.1 — viem is listed in dependencies', () => {
    // addresses.ts imports `import type { Address } from 'viem'`
    // This MUST be a declared dependency to avoid breakage if package is published
    expect(pkg.dependencies).toHaveProperty('viem');
  });

  it('FINDING-4.2 — viem version is semver-compatible', () => {
    const viemVersion = pkg.dependencies?.viem;
    expect(viemVersion).toBeDefined();
    // Should be a valid semver range (e.g., "^2.0.0", "~2.14.0")
    expect(viemVersion).toMatch(/^[\^~]?[\d]+\./);
  });
});
