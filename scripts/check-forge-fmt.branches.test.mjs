// Branch fixtures for check-forge-fmt.mjs (gate in strict mode).
//
// The gate shells out to `forge` — its branch logic must be exercised
// without needing forge itself to break. These fixtures put a fake `forge`
// shim on PATH (each test own temp dir):
//   (a) rc=1 with parseable diffs    → exit 1 (unfinished formatting)
//   (b) rc=1 with NO parseable diffs → exit 1 (broken execution — the win32
//       shape where cmd.exe reports status 1 for a missing binary)
//   (c) rc=2 (crash)                 → exit 1
// The pass branch (rc=0 → exit 0) is covered by the live-tree run in
// check-forge-fmt.test.mjs.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GATE = fileURLToPath(new URL('./check-forge-fmt.mjs', import.meta.url));

/** Run the gate with a fake `forge` on PATH. */
function runGate({ stdout = [], exit = 0 }) {
  const dir = mkdtempSync(join(tmpdir(), 'forge-fmt-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  // Windows batch redirects stderr with `1>&2` BEFORE the command (sh syntax differs).
  const lines = stdout.map((l) => `echo ${l}`); // gate reads forge stdout (parseable-diff header)
  if (process.platform === 'win32') {
    // The gate resolves forge via cmd.exe (shell:true) → .cmd shim.
    writeFileSync(
      join(bin, 'forge.cmd'),
      `@echo off\r\n${lines.join('\r\n')}\r\nEXIT /B ${exit}\r\n`,
    );
  } else {
    writeFileSync(join(bin, 'forge'), `#!/bin/sh\n${lines.join('\n')}\nexit ${exit}\n`);
  }
  const r = spawnSync(process.execPath, [GATE], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`,
    },
  });
  rmSync(dir, { recursive: true, force: true });
  return { status: r.status, stderr: r.stderr ?? '' };
}

test('gate: rc=1 with parseable diffs → FAIL (unfinished formatting)', () => {
  const r = runGate({ stdout: ['Diff in src/Foo.sol:', '  ndiff'], exit: 1 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /sin formato/);
});

test('gate: rc=1 with NO parseable diffs → FAIL-CLOSED (broken execution shape)', () => {
  const r = runGate({ stdout: [], exit: 1 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /FAIL-CLOSED/);
});

test('gate: rc=2 (crash) → FAIL-CLOSED', () => {
  const r = runGate({ stdout: [], exit: 2 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /FAIL-CLOSED|no se pudo ejecutar/);
});
