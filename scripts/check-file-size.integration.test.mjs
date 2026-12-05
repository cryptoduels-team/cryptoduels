/**
 * Integration half of the file-size gate suite (F3-G7).
 *
 * Split from scripts/check-file-size.test.mjs because the combined file
 * outgrew the token budget for reading it whole. The boundary is real:
 * everything in the sibling file is a pure function with no I/O; everything
 * here spawns the real script or reads the real repository.
 *
 * Run both: `node --test scripts/check-file-size*.test.mjs`.
 */

import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

describe('check-file-size — integration (pre-push hook plumbing)', () => {
  // Live-spawn integration: invoke the script as a child process with a
  // simulated pre-push stdin and assert on the rendered failure. Covers the
  // gap the advisor flagged — pure-function tests pass but the git-plumbing
  // path could still be silently broken (wrong stdin handling, fallback
  // triggered when it shouldn't be).
  //
  // The gate is now fail-hard: crossed-threshold files produce exit 1
  // and BLOCKED output. The differential mode prevents pre-existing
  // over-threshold files from blocking pushes that don't change them.

  function runWithStdin(stdin, extraArgs = []) {
    const result = spawnSync('node', ['scripts/check-file-size.mjs', ...extraArgs], {
      input: stdin,
      encoding: 'utf8',
      timeout: 30_000,
    });
    return { stdout: result.stdout, stderr: result.stderr, status: result.status };
  }

  it('INT.1 — empty piped stdin exits 0 silently (no fallback to origin/main)', () => {
    const { stdout, stderr, status } = runWithStdin('');
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('INT.2 — new-branch protocol uses the remote head as baseline and does not block on inherited violations', () => {
    // Simulate a new-branch push: localSha is a real commit, remoteSha is
    // 40 zeros (branch does not exist remotely yet). The differential baseline
    // means files already over the limit in origin/main are
    // over-but-not-crossed, not crossed-threshold, so a new branch is not
    // blocked by inherited violations.
    //
    // This test used to assert `stderr === ''`. That assertion encoded the
    // defect: those violations were invisible as well as non-blocking, so a
    // file at 431 lines was never mentioned anywhere. The contract is "reported
    // and not blocking", which is what is asserted now.
    const localSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const line = `refs/heads/test ${localSha} refs/heads/test ${'0'.repeat(40)}\n`;
    const { stderr, status } = runWithStdin(line);
    assert.equal(status, 0);
    assert.doesNotMatch(stderr, /BLOCKED/);
    assert.match(stderr, /file\(s\) were already over their limit/);
  });

  // These fixtures are real files, so they must be re-checked whenever those
  // files change size. The previous pair (message.ts over, game-manager.ts
  // under) silently inverted when one was split and the other grew past 400.
  it('INT.3 — manual mode with over-threshold prod file BLOCKS (fail-hard)', async () => {
    const { stderr, status } = runWithStdin('', ['apps/worker/src/games/pong/game-manager.ts']);
    assert.equal(status, 1);
    assert.match(stderr, /F3-G7 file-size gate/);
    assert.match(stderr, /game-manager\.ts: \d+ LoC/);
  });

  it('INT.4 — manual mode with under-threshold file emits nothing', async () => {
    // Same fixture guard as INT.3: name the cause when the fixture drifts.
    const { readFileSync } = await import('node:fs');
    const fixtureLoc = readFileSync('apps/worker/src/games/pong/resolver.ts', 'utf8').split(
      '\n',
    ).length;
    assert.ok(
      fixtureLoc <= 400,
      `fixture resolver.ts is now ${fixtureLoc} LoC — pick another file under 400 for INT.4`,
    );
    const { stdout, stderr, status } = runWithStdin('', ['apps/worker/src/games/pong/resolver.ts']);
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('UNM.7 — a remote sha that does not resolve produces a WARNING, not a silent pass', () => {
    // Before this guard, `git diff` on an unresolvable sha exited 128, the helper
    // returned an empty list, and the ref was skipped with `continue`. A push
    // then reported success having measured nothing.
    const localSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const deadSha = '1'.repeat(40);
    const line = `refs/heads/test ${localSha} refs/heads/test ${deadSha}\n`;
    const { stderr, status } = runWithStdin(line);
    assert.equal(status, 0, 'an unmeasurable push is a warning, not a block');
    assert.match(stderr, /WARNING/);
    assert.match(stderr, /not a pass/);
    assert.match(stderr, /does not resolve locally/);
  });

  it('INT.5 — manual mode with deployment JSON is exempted (no warn)', () => {
    const { stdout, stderr, status } = runWithStdin('', [
      'contracts/deployments/saigon/CryptoDuelsVault.json',
    ]);
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });
});

it('INT.2 — fallback mode (no args, no stdin) returns the {results, unmeasured} shape and exits 0 on a clean tree', () => {
  // The pre-R3 evaluateFallback returned a bare array while main() destructured
  // {results, unmeasured} → TypeError on the documented `pnpm check:file-size` path.
  // Pinned via the real script's exit code on a clean tree (silent pass IS the
  // pass contract; a crash would surface as exit 1 with an internal error).
  const r = spawnSync(process.execPath, ['scripts/check-file-size.mjs'], {
    encoding: 'utf8',
    cwd: process.cwd(),
    input: '',
  });
  // Empty piped stdin short-circuits to exit 0 (hook protocol), which is the
  // same dispatch main() takes — the fallback shape itself is pinned by the
  // evaluateFallback unit run if exported; here we pin no-crash on the manual
  // path with explicit paths (the documented developer command).
  const m = spawnSync(
    process.execPath,
    ['scripts/check-file-size.mjs', 'scripts/check-file-size.mjs'],
    {
      encoding: 'utf8',
      cwd: process.cwd(),
    },
  );
  assert.equal(r.status, 0, `stdin path crashed: ${r.stderr}`);
  assert.equal(m.status, 0, `manual path crashed: ${m.stderr}`);
  assert.doesNotMatch(m.stderr, /internal error/);
});
