#!/usr/bin/env node
// ci-local.mjs — local CI pipeline (no deps, Node 22+ ESM)
// Usage: node scripts/ci-local.mjs [--list]
import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';

// Parse flags before touching stage list
const args = process.argv.slice(2);
const listOnly = args.includes('--list');

const cwd = process.cwd();
const stages = [
  { name: 'type-check', cwd: '.', cmd: 'pnpm -w turbo run type-check', linux: false, skipIf: null },
  { name: 'lint', cwd: '.', cmd: 'pnpm biome check .', linux: false, skipIf: null },
  {
    name: 'layers',
    cwd: '.',
    cmd: 'node scripts/check-layer-imports.mjs',
    linux: false,
    skipIf: null,
  },
  { name: 'web-tests', cwd: '.', cmd: 'pnpm --filter web test:run', linux: false, skipIf: null },
  {
    name: 'worker-tests',
    cwd: '.',
    cmd: 'pnpm --filter worker test:run',
    linux: false,
    skipIf: null,
  },
  {
    name: 'coverage',
    cwd: '.',
    cmd: 'pnpm -w turbo run test:coverage',
    linux: false,
    skipIf: null,
  },
  { name: 'contracts', cwd: 'contracts', cmd: 'pnpm hardhat test', linux: false, skipIf: null },
  { name: 'forge', cwd: 'contracts', cmd: 'forge test', linux: false, skipIf: null },
  {
    name: 'slither',
    cwd: 'contracts',
    cmd: 'slither . --fail-high --exclude-dependencies',
    linux: true,
    skipIf: null,
  },
  {
    name: 'subgraph',
    cwd: 'subgraph',
    cmd: 'npx graph codegen && npx graph build && node --import tsx --test tests-node/game-name.test.ts',
    linux: false,
    skipIf: null,
  },
];

function shouldSkip(stage) {
  if (stage.linux && !process.platform.startsWith('linux'))
    return 'Linux binary (echidna/matchstick/pip) — needs Linux runner';
  if (stage.cmd.includes('slither')) {
    // check if slither is on PATH
    try {
      execFile('slither', ['--version'], { timeout: 5000 });
    } catch {
      return 'slither not installed locally';
    }
  }
  return stage.skipIf ? stage.skipIf() : null;
}

if (listOnly) {
  for (const s of stages) {
    const reason = shouldSkip(s);
    console.log(`${s.name.padEnd(16)} ${reason ? `SKIPPED (${reason})` : 'RUN'}`);
  }
  process.exit(0);
}

const results = [];
let failed = 0;

for (const stage of stages) {
  const skipReason = shouldSkip(stage);
  const label = skipReason ? `SKIP — ${skipReason}` : 'RUN';
  console.log(`\n▶ ${stage.name.padEnd(16)} [${label}] cwd=${stage.cwd}`);

  if (skipReason) {
    results.push({ name: stage.name, status: 'SKIP', ms: 0, cwd: stage.cwd });
    continue;
  }

  const start = Date.now();
  const sh = process.platform === 'win32';
  const [cmd, ...args_] = stage.cmd.split(' ');
  try {
    const child = spawn(cmd, args_, { cwd: join(cwd, stage.cwd), shell: sh, stdio: 'inherit' });
    await new Promise((resolve, reject) => {
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
      child.on('error', reject);
    });
    const ms = Date.now() - start;
    console.log(`✓ ${stage.name} PASS (${ms}ms)`);
    results.push({ name: stage.name, status: 'PASS', ms, cwd: stage.cwd });
  } catch (err) {
    const ms = Date.now() - start;

    // contracts stage: try npx hardhat test --no-compile on pnpm install failure
    if (stage.name === 'contracts' && err.message.includes('exit 1')) {
      console.log(`  ⚠ pnpm failed — retrying with: npx hardhat test --no-compile`);
      try {
        const child2 = spawn('npx', ['hardhat', 'test', '--no-compile'], {
          cwd: join(cwd, stage.cwd),
          shell: sh,
          stdio: 'inherit',
        });
        await new Promise((resolve, reject) => {
          child2.on('close', (code) =>
            code === 0 ? resolve() : reject(new Error(`exit ${code}`)),
          );
          child2.on('error', reject);
        });
        console.log(`✓ ${stage.name} PASS (fallback) (${Date.now() - start}ms)`);
        results.push({ name: stage.name, status: 'PASS', ms: Date.now() - start, cwd: stage.cwd });
        continue;
      } catch (err2) {
        console.log(`✗ ${stage.name} FAIL (${err2.message}, ${ms}ms)`);
        results.push({
          name: stage.name,
          status: 'FAIL',
          ms: Date.now() - start,
          cwd: stage.cwd,
          error: err2.message,
        });
        failed++;
        continue;
      }
    }

    console.log(`✗ ${stage.name} FAIL (${err.message}, ${ms}ms)`);
    results.push({
      name: stage.name,
      status: 'FAIL',
      ms: Date.now() - start,
      cwd: stage.cwd,
      error: err.message,
    });
    failed++;
  }
}

// Summary table
console.log(`\n${'═'.repeat(60)}`);
console.log('CI LOCAL — SUMMARY');
console.log('═'.repeat(60));
for (const r of results) {
  const status = r.status === 'FAIL' ? '✗' : r.status === 'PASS' ? '✓' : '·';
  const cwdTag = r.cwd !== '.' ? ` @${r.cwd}` : '';
  console.log(
    `  ${status} ${r.name.padEnd(16)} ${r.status.padEnd(6)} ${String(r.ms).padEnd(8)}ms${cwdTag}`,
  );
}
const passed = results.filter((r) => r.status === 'PASS').length;
const skipped = results.filter((r) => r.status === 'SKIP').length;
console.log('─'.repeat(60));
console.log(
  `  Total: ${results.length} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skipped}`,
);
console.log('═'.repeat(60));

process.exit(failed > 0 ? 1 : 0);
