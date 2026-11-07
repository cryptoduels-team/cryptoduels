/**
 * Tests for scripts/hooks/check-new-deps.mjs — supply-chain freshness gate.
 *
 * All tests are pure (no network, no git) except where explicitly
 * injecting fake data.  Run via:
 *
 *   node --test scripts/hooks/check-new-deps.test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const _require = createRequire(import.meta.url);
const ROOT = process.cwd();

/* ------------------------------------------------------------------ */
/*  1 — collectChangedDependencies: added dependency detected           */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — detects newly added dependency', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: {}, devDependencies: {} };
  const staged = {
    dependencies: { lodash: '4.17.21' },
    devDependencies: {},
  };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'lodash');
  assert.equal(result[0].version, '4.17.21');
});

/* ------------------------------------------------------------------ */
/*  2 — collectChangedDependencies: version change detected             */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — detects version change', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: { lodash: '4.17.20' } };
  const staged = { dependencies: { lodash: '4.17.21' } };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'lodash');
  assert.equal(result[0].version, '4.17.21');
});

/* ------------------------------------------------------------------ */
/*  3 — collectChangedDependencies: identical input → nothing          */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — identical input yields nothing', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: { lodash: '4.17.21' } };
  const staged = { dependencies: { lodash: '4.17.21' } };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 0);
});

/* ------------------------------------------------------------------ */
/*  4 — collectChangedDependencies: removed dependency ignored        */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — removed dependency is ignored', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: { lodash: '4.17.21' } };
  const staged = { dependencies: {} };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 0);
});

/* ------------------------------------------------------------------ */
/*  5 — collectChangedDependencies: devDependencies also detected     */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — detects added devDependencies', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { devDependencies: {} };
  const staged = { devDependencies: { vitest: '2.1.0' } };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'vitest');
});

/* ------------------------------------------------------------------ */
/*  6 — collectChangedDependencies: optionalDependencies also detected*/
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — detects added optionalDependencies', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { optionalDependencies: {} };
  const staged = { optionalDependencies: { fsevents: '2.3.3' } };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, 'fsevents');
});

/* ------------------------------------------------------------------ */
/*  7 — isTooFresh: exactly 7 days → not fresh (passes)               */
/* ------------------------------------------------------------------ */

test('isTooFresh — exactly 7 days is NOT fresh', async () => {
  const m = await import('./check-new-deps.mjs');
  const { isTooFresh } = m;
  const now = Date.now();
  const exactlySevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(isTooFresh(exactlySevenDaysAgo, now, 7), false);
});

/* ------------------------------------------------------------------ */
/*  8 — isTooFresh: 6 days → fresh (blocks)                           */
/* ------------------------------------------------------------------ */

test('isTooFresh — 6 days is fresh (blocks)', async () => {
  const m = await import('./check-new-deps.mjs');
  const { isTooFresh } = m;
  const now = Date.now();
  const sixDaysAgo = new Date(now - 6 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(isTooFresh(sixDaysAgo, now, 7), true);
});

/* ------------------------------------------------------------------ */
/*  9 — isTooFresh: 8 days → not fresh                                */
/* ------------------------------------------------------------------ */

test('isTooFresh — 8 days is NOT fresh', async () => {
  const m = await import('./check-new-deps.mjs');
  const { isTooFresh } = m;
  const now = Date.now();
  const eightDaysAgo = new Date(now - 8 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(isTooFresh(eightDaysAgo, now, 7), false);
});

/* ------------------------------------------------------------------ */
/*  10 — isTooFresh: null publishedAt → not fresh                     */
/* ------------------------------------------------------------------ */

test('isTooFresh — null publishedAt is not fresh', async () => {
  const m = await import('./check-new-deps.mjs');
  const { isTooFresh } = m;
  assert.equal(isTooFresh(null, Date.now(), 7), false);
});

/* ------------------------------------------------------------------ */
/*  11 — exception matching: name matches any version                 */
/* ------------------------------------------------------------------ */

test('matchException — name matches any version', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions, matchException } = m;
  const excs = parseExceptions('lodash\n');
  assert.ok(matchException({ name: 'lodash', version: '4.17.21' }, excs));
  assert.ok(matchException({ name: 'lodash', version: '99.0.0' }, excs));
});

/* ------------------------------------------------------------------ */
/*  12 — exception matching: name@version only that version           */
/* ------------------------------------------------------------------ */

test('matchException — name@version only that specific version', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions, matchException } = m;
  const excs = parseExceptions('lodash@4.17.21\n');
  assert.ok(matchException({ name: 'lodash', version: '4.17.21' }, excs));
  assert.ok(!matchException({ name: 'lodash', version: '4.17.20' }, excs));
});

/* ------------------------------------------------------------------ */
/*  13 — exception matching: comments and blank lines ignored         */
/* ------------------------------------------------------------------ */

test('parseExceptions — ignores comments and blank lines', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions } = m;
  const content = [
    '# This is a comment',
    '',
    'lodash',
    '  ',
    '# Another comment',
    'vitest@2.1.0',
  ].join('\n');
  const excs = parseExceptions(content);
  assert.equal(excs.length, 2);
  assert.equal(excs[0].name, 'lodash');
  assert.equal(excs[0].version, undefined);
  assert.equal(excs[1].name, 'vitest');
  assert.equal(excs[1].version, '2.1.0');
});

/* ------------------------------------------------------------------ */
/*  14 — scoped package exception: split on the LAST @, not the first

  Bug: indexOf('@') on '@babel/core@7.0.0' returns 0 (first @), so the
  line.startsWith('@') branch is taken and the whole '@babel/core@7.0.0'
  is stored as the name with no version — the exception never matches.

  Fix: for scoped names, the separator is the last '@' that is not at index 0.
*/

test('parseExceptions — scoped package @babel/core@7.0.0 splits correctly', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions } = m;
  const excs = parseExceptions('@babel/core@7.0.0\n@scope/pkg\n');
  assert.equal(excs.length, 2);
  assert.equal(excs[0].name, '@babel/core');
  assert.equal(excs[0].version, '7.0.0');
  assert.equal(excs[1].name, '@scope/pkg');
  assert.equal(excs[1].version, undefined);
});

/* ------------------------------------------------------------------ */
/*  15 — accepts a Buffer (readFileSync without encoding)             */
/* ------------------------------------------------------------------ */

test('parseExceptions — accepts a Buffer (readFileSync without encoding)', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions } = m;
  const excs = parseExceptions(Buffer.from('# comment\nlodash\nvitest@2.1.0\n', 'utf8'));
  assert.equal(excs.length, 2);
  assert.equal(excs[0].name, 'lodash');
  assert.equal(excs[1].version, '2.1.0');
});

/* ------------------------------------------------------------------ */
/*  16 — tolerates a missing/undefined file content                   */
/* ------------------------------------------------------------------ */

test('parseExceptions — tolerates a missing/undefined file content', async () => {
  const m = await import('./check-new-deps.mjs');
  const { parseExceptions } = m;
  assert.deepEqual(parseExceptions(undefined), []);
});

/* ------------------------------------------------------------------ */
/*  16b — extractAliasPackage: pulls the underlying name from npm: specs */
/* ------------------------------------------------------------------ */

test('extractAliasPackage — npm:alias@range extracts real package', async () => {
  const m = await import('./check-new-deps.mjs');
  const { extractAliasPackage } = m;
  assert.equal(extractAliasPackage('npm:lodash@^4.0.0'), 'lodash');
  assert.equal(extractAliasPackage('npm:@babel/core@7.0.0'), '@babel/core');
  assert.equal(extractAliasPackage('npm:pkg'), 'pkg'); // no version
});

test('extractAliasPackage — non-npm spec returns null (caller uses dep name)', async () => {
  const m = await import('./check-new-deps.mjs');
  const { extractAliasPackage } = m;
  // Returning the version spec here was the R3-001/R3-002/R4 regression:
  // callers do `extractAliasPackage(dep.version) || dep.name`, so a truthy
  // version string ("^4.0.0") hijacked both the registry query and the
  // exception match. It must be null so the fallback picks dep.name.
  assert.equal(extractAliasPackage('4.17.21'), null);
  assert.equal(extractAliasPackage('^1.0.0'), null);
  assert.equal(extractAliasPackage('workspace:*'), null);
  assert.equal(extractAliasPackage('npm:'), null);
  assert.equal(extractAliasPackage(null), null);
  assert.equal(extractAliasPackage(''), null);
});

/* ------------------------------------------------------------------ */
/*  17 — staging detection: no staged package.json → empty array     */
/* ------------------------------------------------------------------ */

test('collectStagedManifests — no staged package.json → empty array', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectStagedManifests } = m;
  const result = collectStagedManifests(() => 'scripts/hooks/check-new-deps.mjs\n');
  assert.equal(result.length, 0);
});

/* ------------------------------------------------------------------ */
/*  18 — staging detection: staged package.json is picked up           */
/* ------------------------------------------------------------------ */

test('collectStagedManifests — staged package.json detected', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectStagedManifests } = m;
  const result = collectStagedManifests(
    () => 'package.json\nscripts/hooks/test.mjs\npackages/shared/package.json\n',
  );
  assert.equal(result.length, 2);
  assert.equal(result[0], 'package.json');
  assert.equal(result[1], 'packages/shared/package.json');
});

/* ------------------------------------------------------------------ */
/*  19 — staging detection: unstaged manifest is NOT inspected        */
/* ------------------------------------------------------------------ */

test('collectStagedManifests — unstaged files are excluded', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectStagedManifests } = m;
  // Simulate git diff --cached output (only staged changes)
  // An unstaged change would NOT appear here
  const result = collectStagedManifests(() => 'package.json\n');
  assert.equal(result.length, 1);
  assert.ok(
    !result.includes('unstaged/package.json'),
    'unstaged package.json should not be in staged list',
  );
});

/* ------------------------------------------------------------------ */
/*  20 — CLI: no staged package.json → exit 0 quickly, no network     */
/* ------------------------------------------------------------------ */

test('CLI — no staged manifests exits 0 without network', async () => {
  const { spawnSync } = await import('node:child_process');
  // Ensure nothing package.json is staged
  const r = spawnSync(process.execPath, [`${ROOT}/scripts/hooks/check-new-deps.mjs`], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 5000, // should complete well within this
  });
  assert.equal(r.status, 0, `Expected exit 0 but got ${r.status}`);
  // No stderr (network errors) when nothing staged
  assert.equal(r.stderr.trim(), '', 'No stderr output expected when no manifests staged');
});

/* ------------------------------------------------------------------ */
/*  21 — collectChangedDependencies: scoped package (@scope/name)     */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — scoped package names work', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: {} };
  const staged = { dependencies: { '@tanstack/react-query': '5.62.0' } };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, '@tanstack/react-query');
});

/* ------------------------------------------------------------------ */
/*  22 — collectChangedDependencies: multiple deps in one manifest    */
/* ------------------------------------------------------------------ */

test('collectChangedDependencies — multiple new deps in one manifest', async () => {
  const m = await import('./check-new-deps.mjs');
  const { collectChangedDependencies } = m;
  const head = { dependencies: {} };
  const staged = {
    dependencies: { lodash: '4.17.21', axios: '1.7.0' },
    devDependencies: { vitest: '2.1.0' },
  };
  const result = collectChangedDependencies(staged, head);
  assert.equal(result.length, 3);
  const names = result.map((d) => d.name).sort();
  // Just check we got all three
  assert.ok(names.includes('lodash'));
  assert.ok(names.includes('axios'));
  assert.ok(names.includes('vitest'));
});

/* ------------------------------------------------------------------ */
/*  23 — pnpm audit: findings → block the commit                      */
/*                                                                    */
/*  This test drives the audit through the injectable `runAuditFn`     */
/*  option so we can verify the block path without hitting the       */
/*  network.  It REDs until the checkNewDeps function accepts and     */
/*  honours `runAuditFn`.                                              */
/* ------------------------------------------------------------------ */

test('checkNewDeps — pnpm audit findings block', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  // Fake registry query always returns safe dates
  const fakeQuery = () => Promise.resolve({ publishedAt: '2020-01-01T00:00:00.000Z', error: null });
  // Fake audit: return a simulated vulnerability finding
  const fakeAudit = () =>
    Promise.resolve({
      blocked: true,
      warnings: ['WARNING: audit found 1 high vulnerability in lodash'],
      blocks: [],
    });
  const result = await checkNewDeps({
    stagedManifests: [],
    headManifests: {},
    stagedManifestsParsed: {},
    queryRegistryFn: fakeQuery,
    runAuditFn: fakeAudit,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(result.blocked, 'checkNewDeps must block when runAuditFn returns findings');
});

/* ------------------------------------------------------------------ */
/*  24 — pnpm audit: clean → pass, no block                           */
/* ------------------------------------------------------------------ */

test('checkNewDeps — pnpm audit clean passes', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const fakeQuery = () => Promise.resolve({ publishedAt: '2020-01-01T00:00:00.000Z', error: null });
  const fakeAudit = () => Promise.resolve({ blocked: false, warnings: [], blocks: [] });
  const result = await checkNewDeps({
    stagedManifests: [],
    headManifests: {},
    stagedManifestsParsed: {},
    queryRegistryFn: fakeQuery,
    runAuditFn: fakeAudit,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, 'checkNewDeps must not block when runAuditFn is clean');
});

/* ------------------------------------------------------------------ */
/*  25 — pnpm audit: network error → warn and pass (fail-open)        */
/* ------------------------------------------------------------------ */

test('checkNewDeps — pnpm audit network error warns and passes', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const fakeQuery = () => Promise.resolve({ publishedAt: '2020-01-01T00:00:00.000Z', error: null });
  const fakeAudit = () => Promise.reject(new Error('network unreachable'));
  const result = await checkNewDeps({
    stagedManifests: [],
    headManifests: {},
    stagedManifestsParsed: {},
    queryRegistryFn: fakeQuery,
    runAuditFn: fakeAudit,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, 'checkNewDeps must not block on network error (fail-open)');
  assert.ok(
    result.warnings.some((w) => w.includes('NETWORK') || w.includes('audit')), // any audit warning means it was hit
    'checkNewDeps must emit a warning when audit fails',
  );
});

/* ------------------------------------------------------------------ */
/*  26 — pre-commit.sh wires in pnpm audit (not just check-new-deps)  */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — supply-chain audit wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  // The check-new-deps.mjs must be sourced (already tested in test 19)
  assert.ok(
    content.includes('check-new-deps.mjs'),
    'pre-commit.sh must source check-new-deps.mjs (supply-chain audit + freshness gate)',
  );
});

/* ------------------------------------------------------------------ */
/*  27 — classifyAuditOutcome: findings report → blocked              */
/*                                                                    */
/*  pnpm audit exits 1 and writes the report to stdout when findings  */
/*  are found.  The classifier must recognise the report shape and   */
/*  return 'blocked' so the gate actually blocks.                      */
/* ------------------------------------------------------------------ */

test('classifyAuditOutcome — findings on stdout → blocked', async () => {
  const m = await import('./check-new-deps.mjs');
  const { classifyAuditOutcome } = m;
  // Real-world shape: exit-1 child throws, stdout has the report
  const result = classifyAuditOutcome({
    stdout:
      '• Reviewer\n  • Vulnerabilities: 1 \n  • high\n\n  Dependency of   lodash\n  Path of         lodash\n\n\n  found 1 vulnerability\n',
    stderr: '',
    message: 'Command failed: pnpm audit --prod --audit-level high',
  });
  assert.equal(result, 'blocked', 'classifyAuditOutcome must classify findings report as blocked');
});

/* ------------------------------------------------------------------ */
/*  28 — classifyAuditOutcome: no vulnerabilities → clean             */
/* ------------------------------------------------------------------ */

test('classifyAuditOutcome — "found 0 vulnerabilities" → clean', async () => {
  const m = await import('./check-new-deps.mjs');
  const { classifyAuditOutcome } = m;
  const result = classifyAuditOutcome({
    stdout: 'found 0 vulnerabilities',
    stderr: '',
    message: 'Command succeeded',
  });
  assert.equal(result, 'clean', 'classifyAuditOutcome must classify zero findings as clean');
});

/* ------------------------------------------------------------------ */
/*  29 — classifyAuditOutcome: registry error → unavailable           */
/* ------------------------------------------------------------------ */

test('classifyAuditOutcome — registry error → unavailable', async () => {
  const m = await import('./check-new-deps.mjs');
  const { classifyAuditOutcome } = m;
  const result = classifyAuditOutcome({
    stdout: '',
    stderr:
      'ERR_PNPM_REGISTRY_ERR request to https://registry.npmjs.org/-/npm/v1/security/audits failed: getaddrinfo ENOTFOUND registry.npmjs.org',
    message: 'Command failed: pnpm audit --prod --audit-level high',
  });
  assert.equal(
    result,
    'unavailable',
    'classifyAuditOutcome must classify registry errors as unavailable',
  );
});

/* ------------------------------------------------------------------ */
/*  New: guard + lockfile detection tests                             */
/* ------------------------------------------------------------------ */

/*  30 — isMainModule: Windows backslash matches; different file rejects */
/* ------------------------------------------------------------------ */

test('isMainModule — Windows backslash matches; different file rejects', async () => {
  const m = await import('./check-new-deps.mjs');
  const { isMainModule } = m;
  assert.ok(
    isMainModule(
      'file:///Y:/cryptoduels/scripts/hooks/check-new-deps.mjs',
      'Y:\\cryptoduels\\scripts\\hooks\\check-new-deps.mjs',
    ),
  );
  assert.ok(
    !isMainModule('file:///Y:/cryptoduels/scripts/hooks/check-new-deps.mjs', 'Z:/other/file.mjs'),
  );
});

/*  31 — detectLockfileStaging — pnpm-lock staged true; without false  */
/* ------------------------------------------------------------------ */

test('detectLockfileStaging — pnpm-lock staged true; without false', async () => {
  const m = await import('./check-new-deps.mjs');
  const { detectLockfileStaging } = m;
  assert.ok(detectLockfileStaging(['package.json', 'pnpm-lock.yaml']));
  assert.ok(!detectLockfileStaging(['package.json', 'scripts/foo.mjs']));
});

/*  32 — static assert — no require( in module source                  */
/* ------------------------------------------------------------------ */

test('static assert — no require( in module source', async () => {
  const raw = await import('node:fs').then((fs) =>
    fs.promises.readFile(new URL('./check-new-deps.mjs', import.meta.url), 'utf8'),
  );
  assert.ok(!/require\(/.test(raw), 'ESM import only');
});

/* ------------------------------------------------------------------ */
/*  33 — the audit gate must be keyed off the RAW staged list          */
/* ------------------------------------------------------------------ */

test('CLI wiring — pnpm audit runs only via detectLockfileStaging(rawPaths)', async () => {
  const src = readFileSync(`${ROOT}/scripts/hooks/check-new-deps.mjs`, 'utf8');
  // Regression: the filter used to run on `stagedPaths`, which collectStagedManifests
  // already reduced to package.json entries, so it could never match and the audit
  // advertised in the header stayed dead while a pure helper sat unused.
  assert.ok(
    !src.includes("stagedPaths.filter((p) => p.endsWith('pnpm-lock.yaml'))"),
    'the lockfile check must not filter the package.json-only manifest list',
  );
  assert.ok(
    /detectLockfileStaging\(\s*rawPaths/.test(src),
    'the audit gate must call detectLockfileStaging on the raw staged list',
  );
});

/* ------------------------------------------------------------------ */
/*  34 — a lockfile-only staged change must still reach the audit       */
/* ------------------------------------------------------------------ */

test('CLI wiring — early exit does not skip a staged lockfile', async () => {
  const src = readFileSync(`${ROOT}/scripts/hooks/check-new-deps.mjs`, 'utf8');
  // A lockfile-only update (pnpm bumping a transitive dep) stages no
  // package.json; the early exit must not drop the audit in that case.
  assert.ok(
    /if \(stagedPaths\.length === 0 &&\s*!detectLockfileStaging\(/.test(
      src.replace(/\n\s*/g, ' '),
    ) || src.includes('stagedPaths.length === 0 && !detectLockfileStaging('),
    'the no-op exit must also consider a staged lockfile',
  );
});

/* ------------------------------------------------------------------ */
/*  35 — pnpm's real clean output must classify as clean               */
/* ------------------------------------------------------------------ */

test('classifyAuditOutcome — "No known vulnerabilities found" is clean, not blocked', async () => {
  const m = await import('./check-new-deps.mjs');
  const { classifyAuditOutcome } = m;
  // Real pnpm output on a clean audit (observed on this machine).
  assert.equal(
    classifyAuditOutcome({
      stdout: 'No known vulnerabilities found',
      stderr: '',
      message: 'Command succeeded',
    }),
    'clean',
  );
});

/* ------------------------------------------------------------------ */
/*  36 — resolveSpec: core resolution tests                          */

const resolveSpecTestCases = [
  // exact pins
  {
    input: '1.2.3',
    fixture: { versions: ['1.2.2', '1.2.3', '2.0.0'], 'dist-tags': {}, time: {} },
    expected: '1.2.3',
  },
  {
    input: 'v1.2.3',
    fixture: { versions: ['1.2.2', '1.2.3', '2.0.0'], 'dist-tags': {}, time: {} },
    expected: '1.2.3',
  },
  // caret range
  {
    input: '^1.2.3',
    fixture: { versions: ['1.2.0', '1.2.3', '2.0.0'], 'dist-tags': {}, time: {} },
    expected: '1.2.3',
  },
  // tilde range
  {
    input: '~1.2.0',
    fixture: { versions: ['1.2.0', '1.2.5', '1.3.0'], 'dist-tags': {}, time: {} },
    expected: '1.2.5',
  },
  // dist-tags
  {
    input: 'latest',
    fixture: {
      versions: ['1.0.0', '2.0.0'],
      'dist-tags': { latest: '2.0.0', beta: '1.0.0' },
      time: {},
    },
    expected: '2.0.0',
  },
  {
    input: 'beta',
    fixture: {
      versions: ['1.0.0', '2.0.0'],
      'dist-tags': { latest: '2.0.0', beta: '1.0.0' },
      time: {},
    },
    expected: '1.0.0',
  },
  // non-registry specs → unresolvable
  {
    input: 'workspace:*',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  {
    input: 'file:../pkg',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  {
    input: 'link:../other',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  {
    input: 'git+https://github.com/foo/bar.git',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  {
    input: 'github:foo/bar',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  {
    input: 'npm:other@1.0.0',
    fixture: { versions: ['1.0.0'], 'dist-tags': {}, time: {} },
    expected: 'unresolvable-registry-spec',
  },
  // wildcard → highest
  {
    input: '*',
    fixture: { versions: ['1.0.0', '2.0.0', '3.0.0'], 'dist-tags': {}, time: {} },
    expected: '3.0.0',
  },
  {
    input: 'x',
    fixture: { versions: ['1.0.0', '2.0.0', '3.0.0'], 'dist-tags': {}, time: {} },
    expected: '3.0.0',
  },
  // >= range
  {
    input: '>=2.0.0',
    fixture: { versions: ['1.0.0', '2.0.0', '3.0.0'], 'dist-tags': {}, time: {} },
    expected: '3.0.0',
  },
];

test('resolveSpec — core resolution', async () => {
  const m = await import('./check-new-deps.mjs');
  const { resolveSpec } = m;
  for (const tc of resolveSpecTestCases) {
    assert.equal(resolveSpec(tc.input, tc.fixture), tc.expected, `resolveSpec(${tc.input})`);
  }
});

/*  37 — checkNewDeps integration: exact pin old version passes        */
/* ------------------------------------------------------------------ */

test('checkNewDeps — exact pin old version passes with registry data', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const oldDate = new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString();
  const staged = { dependencies: { lodash: '4.17.21' } };
  const head = { dependencies: {} };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': head };
  const registryData = {
    versions: ['4.17.20', '4.17.21'],
    'dist-tags': { latest: '4.17.21' },
    time: { '4.17.20': oldDate, '4.17.21': oldDate },
  };
  const queryFn = () => Promise.resolve({ publishedAt: oldDate, error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, 'Old pinned version should pass');
});

/* ------------------------------------------------------------------ */
/*  38 — checkNewDeps integration: ^ range resolving to old version    */

test('checkNewDeps — ^ range resolving to old version passes', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const oldDate = new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString();
  const staged = { dependencies: { lodash: '^4.17.21' } };
  const head = { dependencies: {} };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': head };
  const registryData = {
    versions: ['4.17.20', '4.17.21'],
    'dist-tags': { latest: '4.17.21' },
    time: { '4.17.20': oldDate, '4.17.21': oldDate },
  };
  const queryFn = () => Promise.resolve({ publishedAt: oldDate, error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, '^ range resolving to old version should pass');
});

/* ------------------------------------------------------------------ */
/*  39 — checkNewDeps integration: workspace: → warning, no block      */

test('checkNewDeps — workspace: spec warns but does not block', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const staged = { dependencies: { 'my-pkg': 'workspace:*' } };
  const head = { dependencies: {} };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': head };
  const registryData = { versions: [], 'dist-tags': {}, time: {} };
  const queryFn = () => Promise.resolve({ publishedAt: null, error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, 'workspace: should not block');
  assert.ok(
    result.warnings.some((w) => w.includes('unresolvable') || w.includes('workspace')),
    'checkNewDeps must emit a warning for unresolvable specs',
  );
});

/* ------------------------------------------------------------------ */
/*  40 — checkNewDeps integration: missing time[version] → warning     */

test('checkNewDeps — missing time[version] warns but does not block', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const staged = { dependencies: { lodash: '4.17.21' } };
  const head = { dependencies: {} };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': head };
  const registryData = { versions: ['4.17.21'], 'dist-tags': { latest: '4.17.21' }, time: {} };
  const queryFn = () => Promise.resolve({ publishedAt: null, error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(!result.blocked, 'missing time[version] should not block');
  assert.ok(
    result.warnings.some((w) => w.includes('time') || w.includes('4.17.21')),
    'checkNewDeps must warn when time[resolvedVersion] is missing',
  );
});

/* ------------------------------------------------------------------ */
/*  41 — satisfiesRange: operators after the dead-clause cleanup        */

test('satisfiesRange — >=, >, <=, <, ^ and ~ compare correctly', async () => {
  const m = await import('./check-new-deps.mjs');
  const { satisfiesRange } = m;
  // >= and <= are checked before > and < so equality holds on both sides.
  assert.equal(satisfiesRange('1.0.0', '>=1.0.0'), true, '>= must include equality');
  assert.equal(satisfiesRange('0.9.9', '>=1.0.0'), false, '>= must reject lower');
  assert.equal(satisfiesRange('1.0.0', '>1.0.0'), false, '> must exclude equality');
  assert.equal(satisfiesRange('1.0.1', '>1.0.0'), true, '> must accept higher');
  assert.equal(satisfiesRange('1.0.0', '<=1.0.0'), true, '<= must include equality');
  assert.equal(satisfiesRange('1.0.1', '<=1.0.0'), false, '<= must reject higher');
  assert.equal(satisfiesRange('1.0.0', '<1.0.0'), false, '< must exclude equality');
  assert.equal(satisfiesRange('0.9.9', '<1.0.0'), true, '< must accept lower');
  // caret / tilde
  assert.equal(satisfiesRange('1.2.0', '^1.0.0'), true, '^ must accept same-major');
  assert.equal(satisfiesRange('2.0.0', '^1.0.0'), false, '^ must reject next-major');
  assert.equal(satisfiesRange('0.0.9', '^0.0.8'), true, '^0.0.x must stay on patch');
  assert.equal(satisfiesRange('1.0.5', '~1.0.0'), true, '~ must accept same-minor');
  assert.equal(satisfiesRange('1.1.0', '~1.0.0'), false, '~ must reject next-minor');
  // exact / wildcard
  assert.equal(satisfiesRange('4.17.21', '4.17.21'), true, 'exact pin must match');
  assert.equal(satisfiesRange('4.17.21', '*'), true, '* must match anything');
});

/* ------------------------------------------------------------------ */
/*  42 — ordinary deps must be queried by NAME and keep their          */
/*       exceptions (regression test for R3-001 / R3-002 / R4)         */
/* ------------------------------------------------------------------ */

test('checkNewDeps — ordinary dep: registry queried by name, exception still matches', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const queried = [];
  const queryFn = (name) => {
    queried.push(name);
    // null registryData drives the warn branch so we also exercise R3-001:
    // a bogus query name ("^4.0.0") would have produced the same warning,
    // so the assertion below on `queried` is the real guard.
    return Promise.resolve({ publishedAt: null, error: null, registryData: null });
  };
  const staged = { dependencies: { lodash: '^4.0.0', 'left-pad': '1.0.0' } };
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: { 'package.json': { dependencies: {} } },
    stagedManifestsParsed: { 'package.json': staged },
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [{ name: 'left-pad' }],
    limitDays: 7,
    now: Date.now(),
  });

  assert.deepEqual(
    [...queried].sort(),
    ['left-pad', 'lodash'],
    'the registry must be queried with package names, never with the version spec',
  );
  assert.ok(
    result.warnings.some((w) => w.includes('left-pad') && w.includes('exception')),
    'dependency-exceptions.txt entries must keep matching ordinary packages',
  );
  assert.ok(!result.blocked, 'a null registry response warns, it does not block');
});

/* ------------------------------------------------------------------ */
/*  44 — npm: alias to a freshly published package BLOCKS             */
/*                                                                    */
/*  Judgment Day JD-A-001. The registry query already used the real   */
/*  package name, so the gate knew what it was looking at — but the   */
/*  raw `npm:...` spec went to `resolveSpec`, which classed it as     */
/*  unresolvable and skipped freshness with only a warning. One line  */
/*  in a manifest bypassed the whole gate.                            */
/* ------------------------------------------------------------------ */

test('checkNewDeps — npm: alias to a freshly published package blocks', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const freshDate = new Date(now - 1 * 24 * 60 * 60 * 1000).toISOString();
  const staged = { dependencies: { lodash: 'npm:evil-pkg@^1.0.0' } };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': { dependencies: {} } };
  const registryData = {
    versions: ['1.0.0'],
    'dist-tags': { latest: '1.0.0' },
    time: { '1.0.0': freshDate },
  };
  const queryFn = () => Promise.resolve({ error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(result.blocked, 'an npm: alias must not bypass the freshness gate');
});

/* ------------------------------------------------------------------ */
/*  45 — npm: alias with no version pin BLOCKS                        */
/*                                                                    */
/*  `npm:pkg` resolves to whatever is latest, which is the exact case */
/*  the freshness gate exists for.                                    */
/* ------------------------------------------------------------------ */

test('checkNewDeps — npm: alias with no version pin blocks', async () => {
  const m = await import('./check-new-deps.mjs');
  const { checkNewDeps } = m;
  const now = Date.now();
  const staged = { dependencies: { lodash: 'npm:evil-pkg' } };
  const stagedParsed = { 'package.json': staged };
  const headParsed = { 'package.json': { dependencies: {} } };
  const registryData = { versions: ['1.0.0'], 'dist-tags': {}, time: {} };
  const queryFn = () => Promise.resolve({ error: null, registryData });
  const result = await checkNewDeps({
    stagedManifests: ['package.json'],
    headManifests: headParsed,
    stagedManifestsParsed: stagedParsed,
    queryRegistryFn: queryFn,
    runAuditFn: null,
    timeoutMs: 5000,
    exceptions: [],
    limitDays: 7,
    now,
  });
  assert.ok(result.blocked, 'an npm: alias with no version pin cannot be verified and must block');
});
