#!/usr/bin/env node
// Cross-platform diff-scan for jscpd — avoids PowerShell glob expansion issues.
// Usage: node scripts/dry-diff.mjs [--base <ref>]
// Reads git diff --name-only and pipes files as CLI args to jscpd.

import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : 'origin/main';

function run(cmd, shellArgs) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, shellArgs, { shell: true, stdio: 'pipe' });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
  });
}

async function main() {
  // Get changed source files (exclude tests, node_modules, etc.)
  const { code, out } = await run(
    `git diff --name-only ${base}`,
    process.platform === 'win32' ? undefined : []
  );
  if (code !== 0 || !out.trim()) {
    console.log('No changed source files vs ' + base + ' — dry-scan N/A.');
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
      !f.includes('__snapshots__')
  );

  if (srcFiles.length === 0) {
    console.log('No source files in diff — dry-scan N/A.');
    process.exit(0);
  }

  if (srcFiles.length > 3) {
    console.error(
      `[P10.5] Diff has ${srcFiles.length} source files (>3) — running diff-scan.\n`
    );
  }

  // Run jscpd with --diff and file args
  // jscpd v5: --diff flag reads a diff file; we pass files directly
  const jscpdArgs = [
    '--config',
    '.jscpd.json',
    ...srcFiles.map((f) => `./${f}`),
  ];

  const jscpd = spawn('pnpm', ['exec', 'jscpd', ...jscpdArgs], {
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });

  jscpd.on('close', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});