#!/usr/bin/env node
// Cross-platform diff-scan for jscpd — avoids PowerShell glob expansion issues.
// Usage: node scripts/dry-diff.mjs [--base <ref>]
// Reads git diff --name-only and pipes files as CLI args to jscpd.

import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : 'origin/main';

// Only git refs reach git as argv; anything else (shell metacharacters,
// spaces, option smuggling) is rejected before any process is spawned.
const VALID_BASE = /^[A-Za-z0-9._/@-]+$/;
if (!base || !VALID_BASE.test(base)) {
  console.error(`[dry-diff] invalid --base ref ${JSON.stringify(base ?? null)}; expected ${VALID_BASE}`);
  process.exit(1);
}

const GIT_DIFF_ATTEMPTS = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnCollect(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

// Transient git failures (locked index, flaky FS) are retried with
// exponential backoff + jitter; after the third failed attempt the
// scan exits non-zero instead of silently reporting "N/A".
async function gitDiffNameOnly() {
  for (let attempt = 1; attempt <= GIT_DIFF_ATTEMPTS; attempt++) {
    try {
      const { code, out, err } = await spawnCollect('git', ['diff', '--name-only', base]);
      if (code === 0) return out;
      console.error(
        `[dry-diff] git diff failed (attempt ${attempt}/${GIT_DIFF_ATTEMPTS}): ${err.trim() || `exit ${code}`}`,
      );
    } catch (spawnErr) {
      console.error(
        `[dry-diff] git spawn failed (attempt ${attempt}/${GIT_DIFF_ATTEMPTS}): ${spawnErr.message}`,
      );
    }
    if (attempt < GIT_DIFF_ATTEMPTS) {
      await sleep(2 ** (attempt - 1) * 200 + Math.random() * 100);
    }
  }
  process.exit(1);
}

async function main() {
  // Get changed source files (exclude tests, node_modules, etc.)
  const out = await gitDiffNameOnly();
  if (!out.trim()) {
    console.error(`No changed source files vs ${base} — dry-scan N/A.`);
    process.exit(0);
  }

  const files = out
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);

  // Source files only per enforce-skills Paso 10.5.1: .ts/.tsx/.sol/.js —
  // normal tests excluded, property tests count, configs/docs excluded.
  const srcFiles = files.filter(
    (f) =>
      /\.(ts|tsx|sol|js)$/.test(f) &&
      !f.includes('node_modules') &&
      (!/\.(test|spec)\.[tj]sx?$/.test(f) || /\.property\.(test|spec)\.[tj]sx?$/.test(f)) &&
      !f.includes('__snapshots__'),
  );

  if (srcFiles.length === 0) {
    console.error('No source files in diff — dry-scan N/A.');
    process.exit(0);
  }

  if (srcFiles.length > 3) {
    console.error(`[P10.5] Diff has ${srcFiles.length} source files (>3) — running diff-scan.\n`);
  }

  // jscpd v5: --diff flag reads a diff file; we pass files directly.
  const jscpdCmdArgs = ['--config', '.jscpd.json', ...srcFiles.map((f) => `./${f}`)];

  // pnpm ships as pnpm.cmd on Windows; Node 20+ refuses to spawn .cmd
  // without a shell (CVE-2024-27980), so on win32 we run it through the
  // shell with a fully quoted command. Safe because every argument below
  // is either a fixed literal or a repo-relative path from `git diff`
  // (the user-controlled `base` was already allow-listed above and never
  // reaches this spawn). On POSIX, spawn pnpm directly with no shell.
  const jscpdArgs = ['exec', 'jscpd', ...jscpdCmdArgs];
  let jscpd;
  if (process.platform === 'win32') {
    const quoted = jscpdArgs.map((a) => `"${a}"`).join(' ');
    jscpd = spawn(`pnpm ${quoted}`, { shell: true, stdio: 'inherit' });
  } else {
    jscpd = spawn('pnpm', jscpdArgs, { stdio: 'inherit' });
  }

  jscpd.on('error', (err) => {
    console.error(`[dry-diff] failed to spawn pnpm: ${err.message}`);
    process.exit(1);
  });

  jscpd.on('close', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
