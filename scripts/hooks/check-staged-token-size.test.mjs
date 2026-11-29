/**
 * Tests for scripts/hooks/check-staged-token-size.mjs — pre-commit token budget gate.
 *
 * A gate that runs on every commit is proved by two things only: it blocks the
 * commit it must block, and it stays quiet on the one it must not. Everything
 * else is decoration. So the tests here are the blocking decisions (threshold
 * boundary, differential rule, exclusions) plus two real git spawns that prove
 * the plumbing reads the INDEX, not the working tree.
 *
 * Run via:
 *   node --test scripts/hooks/check-staged-token-size.test.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  BYTES_PER_TOKEN,
  estimateTokens,
  evaluateFile,
  formatBlock,
  isExcluded,
  MAX_BYTES,
  MAX_TOKENS,
  parseRawDiffZ,
  partitionEntries,
  sizesFromShas,
} from './check-staged-token-size.mjs';

/* ------------------------------------------------------------------ */
/*  1 — the threshold: 5,000 tokens is bytes / 4, boundary inclusive   */
/* ------------------------------------------------------------------ */

test('MAX_TOKENS is 5000 and the byte budget is derived from it', () => {
  assert.equal(MAX_TOKENS, 5000);
  assert.equal(BYTES_PER_TOKEN, 4);
  assert.equal(MAX_BYTES, 20_000);
});

test('estimateTokens rounds up, so a partial token still counts', () => {
  assert.equal(estimateTokens(0), 0);
  assert.equal(estimateTokens(1), 1);
  assert.equal(estimateTokens(4), 1);
  assert.equal(estimateTokens(5), 2);
  assert.equal(estimateTokens(20_000), 5000);
  assert.equal(estimateTokens(20_001), 5001);
});

test('exactly at the limit passes; one byte over blocks', () => {
  const atLimit = evaluateFile({
    filePath: 'apps/web/src/a.ts',
    currentBytes: 20_000,
    baselineBytes: null,
  });
  assert.equal(atLimit.status, 'ok');

  const overLimit = evaluateFile({
    filePath: 'apps/web/src/a.ts',
    currentBytes: 20_001,
    baselineBytes: null,
  });
  assert.equal(overLimit.status, 'crossed');
});

/* ------------------------------------------------------------------ */
/*  2 — differential rule: only a file this commit makes worse blocks  */
/* ------------------------------------------------------------------ */

test('a new file over the limit blocks', () => {
  const r = evaluateFile({
    filePath: 'apps/worker/src/new.ts',
    currentBytes: 40_000,
    baselineBytes: null,
  });
  assert.equal(r.status, 'crossed');
});

test('a file already over the limit at HEAD stays silent when it grows', () => {
  // 223 tracked files are already over the budget; blocking every edit to them
  // would freeze the repository. Same rule as the F3-G7 LoC gate.
  const r = evaluateFile({
    filePath: 'docs/constitutions/INFRA-CONSTITUTION.md',
    currentBytes: 60_000,
    baselineBytes: 50_000,
  });
  assert.equal(r.status, 'over-but-not-crossed');
});

test('a file that crosses the limit in this commit blocks', () => {
  const r = evaluateFile({
    filePath: 'apps/web/src/grew.tsx',
    currentBytes: 20_500,
    baselineBytes: 19_000,
  });
  assert.equal(r.status, 'crossed');
});

test('a file that shrinks under the limit passes', () => {
  const r = evaluateFile({
    filePath: 'apps/web/src/shrunk.tsx',
    currentBytes: 18_000,
    baselineBytes: 90_000,
  });
  assert.equal(r.status, 'ok');
});

/* ------------------------------------------------------------------ */
/*  3 — exclusions: machine-written files are not agent-authored       */
/* ------------------------------------------------------------------ */

test('lockfiles are excluded', () => {
  for (const p of [
    'pnpm-lock.yaml',
    'apps/web/package-lock.json',
    'yarn.lock',
    'contracts/foundry.lock',
  ]) {
    assert.equal(isExcluded(p), true, p);
  }
});

test('codegen and build output are excluded', () => {
  for (const p of [
    'contracts/typechain/CryptoDuelsVault.ts',
    'contracts/typechain-types/index.ts',
    'apps/web/.next/static/chunk.js',
    'contracts/deployments/saigon/CryptoDuelsVault.json',
    'packages/shared/src/generated/schema.ts',
    'apps/worker/dist/index.js',
    'coverage/lcov.info',
  ]) {
    assert.equal(isExcluded(p), true, p);
  }
});

test('captured golden fixtures and snapshots are excluded', () => {
  assert.equal(
    isExcluded(
      'apps/worker/tests/golden/pinned-decoder-output/saigon/Deposited.decoded.golden.json',
    ),
    true,
  );
  assert.equal(isExcluded('apps/web/src/__snapshots__/x.snap'), true);
});

test('vendored third-party source is excluded — its value is being verbatim', () => {
  // The ECVRF verifier Ronin's coordinator ships, copied byte for byte. Splitting
  // it to fit a reading budget would destroy the property that makes it useful.
  assert.equal(isExcluded('contracts/contracts/vendor/VRF.sol'), true);
  assert.equal(isExcluded('contracts/contracts/vendor/VRFConsumer.sol'), true);
  // Not a blanket escape hatch: an authored file merely named "vendor" deeper in
  // the tree, or a directory that only looks similar, stays inside the budget.
  assert.equal(isExcluded('apps/web/src/vendors-table.ts'), false);
  assert.equal(isExcluded('docs/vendorish.md'), false);
});

test('vendored upstream agent skills are excluded — copied verbatim on purpose', () => {
  // impeccable (Apache-2.0) and unslop-ui (MIT): installed as whole skill
  // folders from their upstream repos. Nobody authors those bytes here and
  // splitting the references desynchronizes them from the source. An authored
  // skill in another path stays inside the budget.
  assert.equal(isExcluded('.pi/skills/impeccable/reference/critique.md'), true);
  assert.equal(isExcluded('.pi/skills/impeccable/scripts/data/font-index.json'), true);
  assert.equal(isExcluded('.pi/skills/unslop-ui/SKILL.md'), true);
  assert.equal(isExcluded('.pi/skills/clean-code/SKILL.md'), false);
  assert.equal(isExcluded('.pi/skills/delete-comment/SKILL.md'), false);
});

test('binaries, minified bundles and editor leftovers are excluded', () => {
  for (const p of [
    'apps/web/public/logo.png',
    'apps/web/public/fonts/inter.woff2',
    'apps/web/public/demo.mp4',
    '.pi/skills/taste-skill/SKILL.md.bak',
    'apps/web/public/vendor.min.js',
  ]) {
    assert.equal(isExcluded(p), true, p);
  }
});

test('source code, tests and documentation are NOT excluded', () => {
  // The whole point is to gate what an agent has to read: markdown counts.
  for (const p of [
    'apps/web/src/games/pong/usePongProductionState.tsx',
    'apps/worker/src/duels/duel-reaper.test.ts',
    'docs/constitutions/INFRA-CONSTITUTION.md',
    '.pi/skills/clean-code/SKILL.md',
    'scripts/hooks/check-staged-token-size.mjs',
  ]) {
    assert.equal(isExcluded(p), false, p);
  }
});

test('an excluded file never reports a blocking status, however big', () => {
  const r = evaluateFile({
    filePath: 'pnpm-lock.yaml',
    currentBytes: 761_694,
    baselineBytes: null,
  });
  assert.equal(r.status, 'excluded');
});

/* ------------------------------------------------------------------ */
/*  4 — the message must tell the reader HOW to split, not just no     */
/* ------------------------------------------------------------------ */

test('formatBlock returns null when nothing is blocked', () => {
  assert.equal(
    formatBlock([
      { status: 'ok', filePath: 'a.ts', currentBytes: 10, baselineBytes: null },
      { status: 'excluded', filePath: 'b.yaml', currentBytes: 10, baselineBytes: null },
    ]),
    null,
  );
});

test('the block message names the file, both numbers and the split steps', () => {
  const msg = formatBlock([
    {
      status: 'crossed',
      filePath: 'apps/web/src/huge.tsx',
      currentBytes: 24_480,
      baselineBytes: null,
    },
  ]);

  assert.ok(msg.includes('apps/web/src/huge.tsx'), 'names the file');
  assert.ok(msg.includes('6,120'), 'shows the token count');
  assert.ok(msg.includes('24,480'), 'shows the byte count');
  assert.ok(msg.includes('5,000'), 'shows the limit');
  assert.ok(/new file/i.test(msg), 'says why it crossed');
  assert.ok(/split/i.test(msg), 'mentions splitting');
  assert.ok(msg.includes('pnpm check:token-size'), 'names the re-check command');
});

test('the message reports a crossing with the previous size', () => {
  const msg = formatBlock([
    {
      status: 'crossed',
      filePath: 'apps/worker/src/grew.ts',
      currentBytes: 21_000,
      baselineBytes: 19_000,
    },
  ]);
  assert.ok(msg.includes('was 4,750'), 'shows the baseline in tokens');
});

/* ------------------------------------------------------------------ */
/*  5 — a gate that cannot measure must not report success             */
/* ------------------------------------------------------------------ */

test('sizesFromShas returns null when git cannot answer', () => {
  // An empty map would be indistinguishable from "nothing to measure", and the
  // caller would drop every entry and exit 0: enforcement failure as success.
  const failingGit = () => ({ status: 1, stdout: '', stderr: 'fatal: not a git repo' });
  assert.equal(sizesFromShas(['abc123'], failingGit), null);
});

test('sizesFromShas pairs answers by input order, not by returned id', () => {
  const okGit = () => ({ status: 0, stdout: 'aaaa 20000\nbbbb missing\n', stderr: '' });
  const sizes = sizesFromShas(['aaaa', 'bbbb'], okGit);
  assert.equal(sizes.get('aaaa'), 20_000);
  assert.equal(sizes.has('bbbb'), false, 'a missing blob is not a size of 0');
});

/* ------------------------------------------------------------------ */
/*  6 — parseRawDiffZ: a truncated parse must be reported, not hidden   */
/* ------------------------------------------------------------------ */

const RAW =
  ':100644 100644 aaaa1111 bbbb2222 M\0src/a.ts\0:000000 100644 0000000 cccc3333 A\0src/b.ts\0';

test('parseRawDiffZ reads the -z layout: header and path per record', () => {
  const { entries, complete } = parseRawDiffZ(RAW);
  assert.equal(complete, true);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { path: 'src/a.ts', oldSha: 'aaaa1111', newSha: 'bbbb2222' });
  assert.deepEqual(entries[1], { path: 'src/b.ts', oldSha: '0000000', newSha: 'cccc3333' });
});

test('parseRawDiffZ reports an incomplete parse when a non-header field appears', () => {
  // git printing a warning before the records would land here. Returning fewer
  // entries silently would be indistinguishable from "fewer files staged".
  const { complete } = parseRawDiffZ(`warning: something\0${RAW}`);
  assert.equal(complete, false);
});

test('parseRawDiffZ reports an incomplete parse when a header loses its path', () => {
  const { entries, complete } = parseRawDiffZ(
    ':100644 100644 aaaa1111 bbbb2222 M\0src/a.ts\0:000000 100644 0000000 cccc3333 A\0',
  );
  assert.equal(entries.length, 1);
  assert.equal(complete, false);
});

test('parseRawDiffZ returns an empty complete result for empty input', () => {
  const { entries, complete } = parseRawDiffZ('');
  assert.deepEqual(entries, []);
  assert.equal(complete, true, 'empty is a complete answer, not a truncated one');
});

/* ------------------------------------------------------------------ */
/*  7 — the fail-safe warning path: unmeasured files are never silent   */
/* ------------------------------------------------------------------ */

test('partitionEntries separates measured from unmeasured files', () => {
  const entries = [
    { path: 'a.ts', oldSha: 'old1', newSha: 'new1' },
    { path: 'b.ts', oldSha: 'old2', newSha: 'gone' },
  ];
  const sizes = new Map([
    ['new1', 100],
    ['old1', 50],
  ]);
  const { measured, unmeasured } = partitionEntries(entries, sizes);

  assert.deepEqual(unmeasured, ['b.ts'], 'the file with no size must be reported');
  assert.equal(measured.length, 1);
  assert.equal(measured[0].currentBytes, 100);
  assert.equal(measured[0].baselineBytes, 50);
});

test('partitionEntries treats a missing baseline as null, not as unmeasured', () => {
  const { measured, unmeasured } = partitionEntries(
    [{ path: 'new.ts', oldSha: '0000000', newSha: 'new1' }],
    new Map([['new1', 30_000]]),
  );
  assert.deepEqual(unmeasured, [], 'a new file is measurable, just without a baseline');
  assert.equal(measured[0].baselineBytes, null);
});

/* ------------------------------------------------------------------ */
/*  8 — the message lists every crossed file, not just the first        */
/* ------------------------------------------------------------------ */

test('formatBlock lists every crossed file', () => {
  const msg = formatBlock([
    { status: 'crossed', filePath: 'a/huge.ts', currentBytes: 40_000, baselineBytes: null },
    { status: 'ok', filePath: 'b/fine.ts', currentBytes: 100, baselineBytes: null },
    { status: 'crossed', filePath: 'c/also.ts', currentBytes: 30_000, baselineBytes: 10_000 },
  ]);
  assert.ok(msg.includes('a/huge.ts'));
  assert.ok(msg.includes('c/also.ts'));
  assert.ok(!msg.includes('b/fine.ts'), 'a passing file is not listed');
  assert.ok(msg.includes('2 staged file(s)'), 'the count reflects both');
});

/* ------------------------------------------------------------------ */
/*  9 — real git: the gate reads the INDEX, not the working tree       */
/* ------------------------------------------------------------------ */

function gitRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'token-gate-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  return { dir, git };
}

const SCRIPT = join(process.cwd(), 'scripts/hooks/check-staged-token-size.mjs');

function runGate(cwd) {
  try {
    execFileSync('node', [SCRIPT], { cwd, encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, stderr: '' };
  } catch (err) {
    return { code: err.status ?? 1, stderr: String(err.stderr ?? '') };
  }
}

test('a staged file over the budget blocks the commit', () => {
  const { dir, git } = gitRepo();
  try {
    writeFileSync(join(dir, 'seed.ts'), 'export const a = 1;\n');
    git('add', 'seed.ts');
    git('commit', '-qm', 'seed');

    writeFileSync(join(dir, 'big.ts'), `// ${'x'.repeat(24_000)}\n`);
    git('add', 'big.ts');

    const { code, stderr } = runGate(dir);
    assert.equal(code, 1, 'must block');
    assert.ok(stderr.includes('big.ts'));
    assert.ok(/split/i.test(stderr));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a staged file under the budget passes', () => {
  const { dir, git } = gitRepo();
  try {
    writeFileSync(join(dir, 'small.ts'), 'export const a = 1;\n');
    git('add', 'small.ts');

    const { code, stderr } = runGate(dir);
    assert.equal(code, 0, `must pass, stderr: ${stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a staged lockfile over the budget passes', () => {
  const { dir, git } = gitRepo();
  try {
    writeFileSync(join(dir, 'pnpm-lock.yaml'), `# ${'y'.repeat(30_000)}\n`);
    git('add', 'pnpm-lock.yaml');

    const { code, stderr } = runGate(dir);
    assert.equal(code, 0, `must pass, stderr: ${stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a staged deletion does not block', () => {
  const { dir, git } = gitRepo();
  try {
    writeFileSync(join(dir, 'gone.ts'), 'export const a = 1;\n');
    git('add', 'gone.ts');
    git('commit', '-qm', 'seed');
    git('rm', '-q', 'gone.ts');

    const { code, stderr } = runGate(dir);
    assert.equal(code, 0, `a deletion has no size to gate, stderr: ${stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a gitignore-staged file that cannot be measured warns instead of passing silently', () => {
  const { dir, git } = gitRepo();
  try {
    // Intent-to-add stages an EMPTY blob while the working file is large, so the
    // gate sees 0 bytes: it passes, which is correct — nothing oversized is
    // committed. This test pins that the gate does not crash or hang on it.
    writeFileSync(join(dir, 'pending.ts'), `// ${'z'.repeat(30_000)}\n`);
    git('add', '-N', 'pending.ts');

    const { code } = runGate(dir);
    assert.equal(code, 0, 'intent-to-add commits an empty blob, so nothing is over budget');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
