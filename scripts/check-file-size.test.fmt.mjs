/**
 * F3-G7 file-size gate — baseline ratchet semantics.
 *
 * Contract: a file that was already over its threshold on the merge-base
 * stays silent (pre-existing debt, reported but non-blocking); a file that
 * CROSSES the threshold through the current diff blocks. This test pins the
 * distinction with a synthetic scenario using temp files, so an refactor of
 * the resolver semantics (e.g. someone making pre-existing debt blocking)
 * breaks loudly here instead of at the next push.
 *
 * It also pins the formatting-invariant carve-out (2026-12-05): a pure
 * formatter run (`forge fmt`, K&R adoption decision) can push a previously
 * passing file over the LoC cap by EXPANDING compact one-liners — zero
 * semantic change, blocker false-positive. Those additions must be
 * whitespace-only: the gate proves it by diffing tokens, not lines.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GATE = fileURLToPath(new URL('./check-file-size.mjs', import.meta.url));

function initRepoOneFile(loc, content) {
  const dir = mkdtempSync(join(tmpdir(), 'f3g7-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  mkdirSync(join(dir, 'contracts/contracts'), { recursive: true });
  const file = join(dir, 'contracts/contracts/Fake.sol');
  writeFileSync(
    file,
    content ?? Array.from({ length: loc }, (_, i) => `uint256 x${i};`).join('\n'),
  );
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('git', ['commit', '-qm', 'base'], { cwd: dir });
  // Fake origin main + symbolic HEAD: the gate's manual mode resolves
  // defaultRemoteHead() for the whitespace-invariant baseline.
  execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], {
    cwd: dir,
  });
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], { cwd: dir });
  return { dir, file };
}

test('F3-G7.9 — formatting-only expansion (token-identical) does not block a previously passing file', () => {
  // 395 real statements under the cap; forge fmt expansion inserts ONLY
  // whitespace/newlines (one-liner → multiline). Token count unchanged.
  const compact = `${Array.from({ length: 190 }, (_, i) => `function f${i}() { return ${i}; }`).join('\n')}\n`;
  const { dir, file } = initRepoOneFile(0, compact);
  try {
    // Expand every one-liner to three lines: LoC balloons +380 (>400), tokens identical.
    const expanded =
      Array.from({ length: 190 }, (_, i) => `function f${i}() {\n    return ${i};\n}`).join('\n') +
      '\n';
    writeFileSync(file, expanded);
    // Silent pass IS the pass contract: exit 0, no block text.
    execFileSync('node', [GATE, 'contracts/contracts/Fake.sol'], { cwd: dir, stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('F3-G7.10 — token growth still blocks (formatting carve-out is not a LoC loophole)', () => {
  const base = `${Array.from({ length: 190 }, (_, i) => `function f${i}() { return ${i}; }`).join('\n')}\n`;
  const { dir, file } = initRepoOneFile(0, base);
  try {
    // Same expansion + a NEW statement appended: LoC over cap AND tokens grew.
    const expanded = Array.from(
      { length: 190 },
      (_, i) => `function f${i}() {\n    return ${i};\n}`,
    ).join('\n');
    writeFileSync(file, `${expanded}\nfunction g99() { return 1; }\n`);
    const _r = execFileSync('node', [GATE, 'contracts/contracts/Fake.sol'], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.fail('token growth over the cap must block');
  } catch (e) {
    // spawnSync throws on non-zero exit for execFileSync; that IS the block.
    assert.ok(String(e.status) === '1', `expected exit 1, got ${e.status}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('F3-G7.11 — pre-push mode: whitespace-only carve-out applies with a remote baseline', () => {
  const compact = `${Array.from({ length: 190 }, (_, i) => `function f${i}() { return ${i}; }`).join('\n')}\n`;
  const { dir, file } = initRepoOneFile(0, compact);
  try {
    const expanded =
      Array.from({ length: 190 }, (_, i) => `function f${i}() {\n    return ${i};\n}`).join('\n') +
      '\n';
    writeFileSync(file, expanded);
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['commit', '-qm', 'fmt'], { cwd: dir });
    execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], {
      cwd: dir,
    });
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD~1'], { cwd: dir });
    const localSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
    const remoteSha = execFileSync('git', ['rev-parse', 'HEAD~1'], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
    // Silent pass: exit 0 (the bug was a crash in pre-push mode because the
    // carve-out read the baseline text batch measure's non-existent .sha field).
    const stdin = `refs/heads/main ${localSha} refs/heads/main ${remoteSha}${String.fromCharCode(10)}`;
    execFileSync('node', [GATE], { cwd: dir, input: stdin, stdio: ['pipe', 'ignore', 'inherit'] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('F3-G7.12 — forge-fmt brace expansion (balanced {} growth) is accepted, identifier growth is not', async () => {
  const { formattingInvariantOutgrowth, tokenize } = await import('./file-size-baseline.mjs');
  // forge fmt expands a single-statement if into braces — measured behavior
  // (K&R adoption): tokens grow ONLY in balanced '{' '}'.
  const base = 'if (x) y();';
  const expanded = 'if (x) {\n    y();\n}';
  assert.equal(formattingInvariantOutgrowth(tokenize(base), tokenize(expanded)), true);
  // Any non-brace token growth (a new statement) still blocks.
  assert.equal(
    formattingInvariantOutgrowth(tokenize(base), tokenize('if (x) {\n    y();\n    z();\n}')),
    false,
  );
  // Unbalanced brace growth is not formatter output.
  assert.equal(formattingInvariantOutgrowth(tokenize(base), tokenize('if (x) {\n    y();')), false);
});

test('F3-G7.13 — pre-push carve-out reads the pushed blob, not a dirty working tree', () => {
  const compact = `${Array.from({ length: 190 }, (_, i) => `function f${i}() { return ${i}; }`).join('\n')}\n`;
  const { dir, file } = initRepoOneFile(0, compact);
  try {
    // Commit a SEMANTIC crossing (token growth) past the cap…
    const expanded = `${Array.from(
      { length: 190 },
      (_, i) => `function f${i}() {\n    return ${i};\n}`,
    ).join('\n')}\nfunction g99() { return 1; }\n`;
    writeFileSync(file, expanded);
    execFileSync('git', ['add', '.'], { cwd: dir });
    execFileSync('git', ['commit', '-qm', 'crossing'], { cwd: dir });
    execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], {
      cwd: dir,
    });
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD~1'], { cwd: dir });
    const localSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
    const remoteSha = execFileSync('git', ['rev-parse', 'HEAD~1'], {
      cwd: dir,
      encoding: 'utf8',
    }).trim();
    // …then DIRTY the working tree back to the compact form. The pushed bytes
    // still cross: the gate must read the blobs, not the disk.
    writeFileSync(file, compact);
    const stdin = `refs/heads/main ${localSha} refs/heads/main ${remoteSha}\n`;
    try {
      execFileSync('node', [GATE], { cwd: dir, input: stdin, stdio: ['pipe', 'ignore', 'pipe'] });
      assert.fail('dirty-tree whitewash must not hide a semantic crossing');
    } catch (e) {
      assert.ok(String(e.status) === '1', `expected exit 1, got ${e.status}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
