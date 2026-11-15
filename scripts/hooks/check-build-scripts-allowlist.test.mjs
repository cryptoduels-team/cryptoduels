/**
 * Tests for parseAllowBuilds — the pure function that reads allowBuilds from
 * pnpm-workspace.yaml content.
 *
 * The gate must distinguish two cases:
 *   1. The allowBuilds key is completely absent → blocking error (null)
 *   2. The allowBuilds key exists but has no approved entries → pass ([])
 *
 * Run:  node --import tsx --test scripts/hooks/check-build-scripts-allowlist.test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { checkBuildScriptsAllowlist, parseAllowBuilds } from './check-build-scripts-allowlist.mjs';

describe('parseAllowBuilds', () => {
  it('AB.1 — returns null when the allowBuilds key is absent', () => {
    // A workspace file that has pnpm settings but no allowBuilds key.
    const content = readFileSync('pnpm-workspace.yaml', 'utf-8');
    const stripped = content
      .split('\n')
      .filter((l) => !l.match(/^\s*allowBuilds/))
      .join('\n');
    assert.strictEqual(
      parseAllowBuilds(stripped),
      null,
      'missing allowBuilds key must return null',
    );
  });

  it('AB.2 — returns an empty array when allowBuilds exists but has no entries', () => {
    assert.deepStrictEqual(parseAllowBuilds('allowBuilds:\n'), []);
    assert.deepStrictEqual(parseAllowBuilds('allowBuilds: {}\n'), []);
    assert.deepStrictEqual(parseAllowBuilds('allowBuilds:\n  '), []);
  });

  it('AB.4 — returns an empty array when allowBuilds is the last line with no newline', () => {
    // An editor that trims the trailing newline leaves `allowBuilds:` as the last
    // bytes of the file. The key is present, so this is an empty allowlist, not a
    // missing key: blocking here would be a false positive on a valid workspace.
    assert.deepStrictEqual(parseAllowBuilds('name: x\nallowBuilds:'), []);
  });

  it('AB.3 — returns an array of approved package names when allowBuilds has entries', () => {
    const content = readFileSync('pnpm-workspace.yaml', 'utf-8');
    const result = parseAllowBuilds(content);
    assert.ok(Array.isArray(result), 'result must be an array');
    // The real file has at least one entry in a working repo — assert the array
    // is non-empty to prove the parser actually extracts the entries.
    assert.strictEqual(
      result.length > 0,
      true,
      'allowBuilds entries must be parsed from the real file',
    );
  });
});

/* ------------------------------------------------------------------ */
/*  AB.5 — an npm: alias must not skip the install-script check       */
/*                                                                    */
/*  Judgment Day JD-A-002. `npm:` is in the unresolvable-prefix list, */
/*  so an aliased dependency skipped this gate with only a warning    */
/*  while the query underneath already knew the real package name.    */
/* ------------------------------------------------------------------ */

describe('checkBuildScriptsAllowlist — npm: alias', () => {
  it('AB.5 — blocks an aliased package whose install script is not allowlisted', async () => {
    const stagedParsed = {
      'package.json': { dependencies: { lodash: 'npm:evil-pkg@^1.0.0' } },
    };
    const result = await checkBuildScriptsAllowlist({
      stagedManifests: ['package.json'],
      headManifests: { 'package.json': { dependencies: {} } },
      stagedManifestsParsed: stagedParsed,
      onlyBuiltDeps: [],
      queryRegistryFn: async () => ({ hasInstallScript: true }),
      timeoutMs: 5000,
    });
    assert.strictEqual(result.blocked, true, 'an npm: alias must not bypass the allowlist gate');
  });
});
