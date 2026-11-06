/**
 * Tests for the manifest helpers shared by the two dependency gates.
 *
 * These run against fake `git show` functions, so they need no repository and
 * no network — which is the point of taking the git call as a parameter.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  collectChangedDependencies,
  extractDeps,
  readManifest,
  readPnpmWorkspace,
} from './manifest-io.mjs';

describe('extractDeps', () => {
  it('MD.1 — returns name/version pairs for the requested key', () => {
    const pkg = { dependencies: { a: '1.0.0', b: '^2.0.0' } };
    assert.deepEqual(extractDeps(pkg, 'dependencies'), [
      { name: 'a', version: '1.0.0' },
      { name: 'b', version: '^2.0.0' },
    ]);
  });

  it('MD.2 — a missing key yields an empty list, not a crash', () => {
    assert.deepEqual(extractDeps({}, 'devDependencies'), []);
    assert.deepEqual(extractDeps({ dependencies: null }, 'dependencies'), []);
  });
});

describe('collectChangedDependencies', () => {
  it('MD.3 — reports added and version-changed entries, ignores unchanged and removed', () => {
    const head = { dependencies: { kept: '1.0.0', bumped: '1.0.0', removed: '1.0.0' } };
    const staged = { dependencies: { kept: '1.0.0', bumped: '2.0.0', added: '3.0.0' } };
    const changed = collectChangedDependencies(staged, head);
    assert.deepEqual(changed.map((d) => d.name).sort(), ['added', 'bumped']);
    assert.equal(changed.find((d) => d.name === 'bumped').version, '2.0.0');
  });

  it('MD.4 — a dependency moving between sections counts as changed', () => {
    // Same name, same version, different key: the lockfile shape changes, so
    // the supply-chain gate must still look at it.
    const head = { dependencies: { x: '1.0.0' } };
    const staged = { devDependencies: { x: '1.0.0' } };
    assert.equal(
      collectChangedDependencies(staged, head).some((d) => d.name === 'x'),
      true,
    );
  });

  it('MD.5 — an empty manifest pair yields no changes', () => {
    assert.deepEqual(collectChangedDependencies({}, {}), []);
  });
});

describe('readManifest', () => {
  it('MD.6 — parses valid JSON', () => {
    assert.deepEqual(
      readManifest(() => '{"a":1}'),
      { a: 1 },
    );
  });

  it('MD.7 — a missing blob reads as null, not as a throw', () => {
    assert.equal(
      readManifest(() => null),
      null,
    );
    assert.equal(
      readManifest(() => ''),
      null,
    );
  });

  it('MD.8 — invalid JSON reads as null', () => {
    assert.equal(
      readManifest(() => '{not json'),
      null,
    );
  });

  it('MD.9 — a throwing git call reads as null', () => {
    assert.equal(
      readManifest(() => {
        throw new Error('git failed');
      }),
      null,
    );
  });
});

describe('readPnpmWorkspace', () => {
  it('MD.10 — returns the file contents', () => {
    assert.equal(
      readPnpmWorkspace(() => 'onlyBuiltDependencies:\n', 'x'),
      'onlyBuiltDependencies:\n',
    );
  });

  it('MD.11 — a missing file reads as an empty string', () => {
    assert.equal(
      readPnpmWorkspace(() => {
        throw new Error('ENOENT');
      }, 'x'),
      '',
    );
  });
});
