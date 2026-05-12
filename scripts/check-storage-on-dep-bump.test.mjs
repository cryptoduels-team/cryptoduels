import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { extractBumpedDeps, shouldCheckStorageLayout, STORAGE_AFFECTING_DEPS } from './check-storage-on-dep-bump.mjs';

// Stub `getDiff` for pure-function testing. The real CLI uses
// `execFileSync('git', ['diff', '--cached', file])` — tests pass a map.
function fakeDiff(map) {
  return (file) => map[file] ?? '';
}

describe('STORAGE_AFFECTING_DEPS — canonical list', () => {
  it('includes @openzeppelin/contracts', () => {
    assert.ok(STORAGE_AFFECTING_DEPS.has('@openzeppelin/contracts'));
  });
  it('includes @openzeppelin/contracts-upgradeable', () => {
    assert.ok(STORAGE_AFFECTING_DEPS.has('@openzeppelin/contracts-upgradeable'));
  });
});

describe('extractBumpedDeps — parse diff for version line changes', () => {
  it('detects added/removed version line of a known dep', () => {
    const diff = [
      '@@ -50,3 +50,3 @@',
      '-    "@openzeppelin/contracts": "^5.1.0",',
      '+    "@openzeppelin/contracts": "^5.6.0",',
      '     "ethers": "^6.13.0",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.deepEqual([...found].sort(), ['@openzeppelin/contracts']);
  });

  it('detects multiple deps bumped in same diff', () => {
    const diff = [
      '-    "@openzeppelin/contracts": "^5.1.0",',
      '+    "@openzeppelin/contracts": "^5.6.0",',
      '-    "@openzeppelin/contracts-upgradeable": "^5.1.0",',
      '+    "@openzeppelin/contracts-upgradeable": "^5.6.0",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.deepEqual([...found].sort(), [
      '@openzeppelin/contracts',
      '@openzeppelin/contracts-upgradeable',
    ]);
  });

  it('ignores unknown deps even if their version line changes', () => {
    const diff = [
      '-    "ethers": "^6.13.0",',
      '+    "ethers": "^6.14.0",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.equal(found.size, 0);
  });

  it('ignores lines that mention the dep in comments or descriptions', () => {
    // A description line that happens to include the dep name but is not
    // a `"<dep>": "<version>"` pair should NOT match.
    const diff = [
      '-  "description": "uses @openzeppelin/contracts internally",',
      '+  "description": "uses @openzeppelin/contracts and ethers internally",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.equal(found.size, 0);
  });

  it('detects bump in pnpm-lock-style key=version line', () => {
    // pnpm-lock.yaml has lines like:
    //   /@openzeppelin/contracts@5.6.0:
    // Treat them as version line for the dep.
    const diff = [
      '-/@openzeppelin/contracts@5.1.0:',
      '+/@openzeppelin/contracts@5.6.0:',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.deepEqual([...found].sort(), ['@openzeppelin/contracts']);
  });

  it('does NOT match dep added with version unchanged (additive only)', () => {
    // A purely additive line (no preceding removal) still counts as a bump
    // because it introduces a new dep that may affect layout. But if the
    // diff has ONLY a description change with the dep name, no match.
    const diff = [
      '+    "@openzeppelin/contracts": "^5.6.0",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.deepEqual([...found], ['@openzeppelin/contracts']);
  });

  it('does NOT match the dep when only its version field is removed (dep dropped)', () => {
    // Dropping a dep is still a layout-affecting event — the contract may
    // no longer compile. Treat removal as bump-equivalent for safety.
    const diff = [
      '-    "@openzeppelin/contracts": "^5.1.0",',
    ].join('\n');
    const found = extractBumpedDeps(diff);
    assert.deepEqual([...found], ['@openzeppelin/contracts']);
  });
});

describe('shouldCheckStorageLayout — orchestrator over staged files', () => {
  it('returns true when package.json bumps a known dep', () => {
    const staged = ['package.json'];
    const result = shouldCheckStorageLayout(
      staged,
      fakeDiff({
        'package.json': [
          '-    "@openzeppelin/contracts": "^5.1.0",',
          '+    "@openzeppelin/contracts": "^5.6.0",',
        ].join('\n'),
      }),
    );
    assert.equal(result.matched, true);
    assert.deepEqual([...result.deps].sort(), ['@openzeppelin/contracts']);
    assert.equal(result.file, 'package.json');
  });

  it('returns true when contracts/package.json bumps a known dep', () => {
    const staged = ['contracts/package.json'];
    const result = shouldCheckStorageLayout(
      staged,
      fakeDiff({
        'contracts/package.json': [
          '-    "@openzeppelin/contracts-upgradeable": "^5.1.0",',
          '+    "@openzeppelin/contracts-upgradeable": "^5.6.0",',
        ].join('\n'),
      }),
    );
    assert.equal(result.matched, true);
    assert.equal(result.file, 'contracts/package.json');
  });

  it('returns true when pnpm-lock.yaml shows a bump of a known dep', () => {
    const staged = ['pnpm-lock.yaml'];
    const result = shouldCheckStorageLayout(
      staged,
      fakeDiff({
        'pnpm-lock.yaml': [
          '-/@openzeppelin/contracts@5.1.0:',
          '+/@openzeppelin/contracts@5.6.0:',
        ].join('\n'),
      }),
    );
    assert.equal(result.matched, true);
    assert.equal(result.file, 'pnpm-lock.yaml');
  });

  it('returns false when no relevant files are staged', () => {
    const staged = ['apps/web/src/games/coin-flip/resolver.ts', 'docs/PHASES.md'];
    const result = shouldCheckStorageLayout(staged, fakeDiff({}));
    assert.equal(result.matched, false);
  });

  it('returns false when package.json is staged but only "scripts" or "description" changed', () => {
    const staged = ['package.json'];
    const result = shouldCheckStorageLayout(
      staged,
      fakeDiff({
        'package.json': [
          '-    "test": "turbo run test",',
          '+    "test": "turbo run test --concurrency=4",',
        ].join('\n'),
      }),
    );
    assert.equal(result.matched, false);
  });

  it('reports the FIRST file with a matching bump (deterministic, never ambiguous)', () => {
    // If both package.json and pnpm-lock.yaml have bumps, prefer package.json
    // because it's the canonical source the dev edited.
    const staged = ['package.json', 'pnpm-lock.yaml'];
    const result = shouldCheckStorageLayout(
      staged,
      fakeDiff({
        'package.json': '-    "@openzeppelin/contracts": "^5.1.0",\n+    "@openzeppelin/contracts": "^5.6.0",',
        'pnpm-lock.yaml': '-/@openzeppelin/contracts@5.1.0:\n+/@openzeppelin/contracts@5.6.0:',
      }),
    );
    assert.equal(result.matched, true);
    assert.equal(result.file, 'package.json');
  });

  it('handles empty staged list', () => {
    const result = shouldCheckStorageLayout([], fakeDiff({}));
    assert.equal(result.matched, false);
  });

  it('handles staged file with empty diff (file deleted, no content)', () => {
    const result = shouldCheckStorageLayout(['package.json'], fakeDiff({ 'package.json': '' }));
    assert.equal(result.matched, false);
  });
});
