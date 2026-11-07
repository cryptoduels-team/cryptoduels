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
  extractAliasPackage,
  extractDeps,
  isSafeManifestPath,
  readAllManifestPairs,
  readManifest,
  readManifestPair,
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

describe('isSafeManifestPath', () => {
  it('MS.1 — accepts ordinary manifest paths', () => {
    assert.equal(isSafeManifestPath('package.json'), true);
    assert.equal(isSafeManifestPath('apps/web/package.json'), true);
    assert.equal(isSafeManifestPath('@scope/pkg/package.json'), true);
  });

  it('MS.2 — rejects shell metacharacters and paths that are not manifests', () => {
    // A hostile path such as `a$(touch pwn)/package.json` must never reach a
    // shell, and a path that is not a manifest must never be read.
    assert.equal(isSafeManifestPath('a$(touch pwn)/package.json'), false);
    assert.equal(isSafeManifestPath('a;whoami/package.json'), false);
    assert.equal(isSafeManifestPath('apps/web/index.ts'), false);
  });

  it('MS.3 — rejects directory traversal (..) in the path', () => {
    // A path that reaches outside the manifest tree must never reach `git show`.
    assert.equal(isSafeManifestPath('../package.json'), false);
    assert.equal(isSafeManifestPath('a/../../package.json'), false);
    assert.equal(isSafeManifestPath('a/../package.json'), false);
    assert.equal(isSafeManifestPath('..'), false);
  });

  it('MS.4 — accepts a segment whose name merely contains two dots', () => {
    // `..` only means traversal as a whole segment. Rejecting it as a substring
    // would refuse a legal directory and teach the next reader the wrong rule.
    assert.equal(isSafeManifestPath('a..b/package.json'), true);
    assert.equal(isSafeManifestPath('pkg..json/package.json'), true);
  });
});

describe('readManifestPair', () => {
  it('MP.1 — reads HEAD and staged from the same path via the injected exec', () => {
    const calls = [];
    const exec = (_cmd, args) => {
      calls.push(args[1]);
      return args[1].startsWith('HEAD:') ? '{"v":"head"}' : '{"v":"staged"}';
    };
    const pair = readManifestPair(exec, 'package.json');
    assert.deepEqual(pair.head, { v: 'head' });
    assert.deepEqual(pair.staged, { v: 'staged' });
    assert.deepEqual(calls, ['HEAD:package.json', ':package.json']);
  });

  it('MP.2 — a git failure on either side yields null, not a throw', () => {
    const exec = () => {
      throw new Error('not a git repo');
    };
    const pair = readManifestPair(exec, 'package.json');
    assert.equal(pair.head, null);
    assert.equal(pair.staged, null);
  });
});

describe('extractAliasPackage', () => {
  it('MA.1 — extracts the real package name from an aliased spec with version', () => {
    assert.equal(extractAliasPackage('npm:lodash-es@^4.17.21'), 'lodash-es');
  });

  it('MA.2 — extracts the real package name from a scoped alias with version', () => {
    assert.equal(extractAliasPackage('npm:@esbuild/win32-x64@0.27.3'), '@esbuild/win32-x64');
  });

  it('MA.3 — returns the alias when there is no version portion', () => {
    assert.equal(extractAliasPackage('npm:lodash-es'), 'lodash-es');
  });

  it('MA.4 — returns the scoped alias when there is no version portion', () => {
    assert.equal(extractAliasPackage('npm:@scope/pkg'), '@scope/pkg');
  });

  it('MA.5 — returns null for a bare npm: prefix with nothing after it', () => {
    assert.equal(extractAliasPackage('npm:'), null);
  });

  it('MA.6 — returns null when the input is not a string', () => {
    assert.equal(extractAliasPackage(123), null);
    assert.equal(extractAliasPackage(null), null);
    assert.equal(extractAliasPackage(undefined), null);
    assert.equal(extractAliasPackage({}), null);
  });

  it('MA.7 — returns null for entries that do not start with npm:', () => {
    assert.equal(extractAliasPackage('^4.0.0'), null);
    assert.equal(extractAliasPackage('workspace:*'), null);
    assert.equal(extractAliasPackage('file:../foo'), null);
  });
});

describe('readAllManifestPairs', () => {
  const exec = () => JSON.stringify({ v: 'ok' });

  it('MR.1 — an unsafe path warns and never reaches the git read', () => {
    // This is the composition both gates depend on: the guard runs, the warning
    // is emitted, and the hostile path is absent from the result.
    const warns = [];
    const { head, staged } = readAllManifestPairs(
      exec,
      ['package.json', '../evil/package.json', 'a$(whoami)/package.json'],
      (m) => warns.push(m),
    );
    assert.deepEqual(warns, [
      '../evil/package.json — rejected by path safety check',
      'a$(whoami)/package.json — rejected by path safety check',
    ]);
    assert.deepEqual(Object.keys(head), ['package.json']);
    assert.deepEqual(Object.keys(staged), ['package.json']);
  });

  it('MR.2 — safe paths are read for both HEAD and index', () => {
    const calls = [];
    const recordingExec = (_cmd, args) => {
      calls.push(args[1]);
      return JSON.stringify({ v: args[1] });
    };
    const { head, staged } = readAllManifestPairs(
      recordingExec,
      ['package.json', 'apps/web/package.json'],
      () => {},
    );
    assert.deepEqual(calls, [
      'HEAD:package.json',
      ':package.json',
      'HEAD:apps/web/package.json',
      ':apps/web/package.json',
    ]);
    assert.deepEqual(head, {
      'package.json': { v: 'HEAD:package.json' },
      'apps/web/package.json': { v: 'HEAD:apps/web/package.json' },
    });
    assert.deepEqual(staged, {
      'package.json': { v: ':package.json' },
      'apps/web/package.json': { v: ':apps/web/package.json' },
    });
  });
});
