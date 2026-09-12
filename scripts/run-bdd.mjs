#!/usr/bin/env node
// Cucumber BDD runner with parallel, shard, tag, and module support.
//
// Flags
//   --parallel N      Run N parallel worker processes
//   --shard INDEX/TOTAL  Distribute tests across CI workers (1-based)
//   --tags EXPRESSION  Override tag filter from cucumber.json
//   --module MODULE    Run only feature files for MODULE
//   --lcov             Generate LCOV coverage from Cucumber JSON report
//   --quiet            Pipe output (CI-friendly)
//   --silent           Silence structured logger output on Windows (WORKER_LOG_LEVEL=off)
//   --all              Alias for full run (default)

import { spawnSync } from 'node:child_process';
import { readFileSync as readFileSyncSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const specsDir = join(root, 'specs', 'features');

// Module -> feature-directory mapping.
// Extend as BDD features grow. Keys are case-insensitive aliases.
const MODULE_PATHS = {
  matchmaking: ['matching', 'matchmaking'],
  duels: ['duels'],
  lifecycle: ['02-duel-lifecycle'],
  events: ['events'],
  saga: ['saga'],
  ws_core: ['websocket-core'],
  pong: ['pong'],
  chess: ['chess'],
  auth: ['authentication'],
  resilience: ['resilience'],
  game_resolution: ['game-resolution'],
  monitoring_reliability: ['monitoring-reliability'],
};

// ── Helpers ────────────────────────────────────────────────────────

async function listFeatureFiles(dir) {
  const results = [];
  async function recurse(d) {
    const entries = await readdir(d, { withFileTypes: true });
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) await recurse(p);
      else if (e.name.endsWith('.feature')) results.push(p);
    }
  }
  await recurse(dir);
  return results;
}

function shard(files, index, total) {
  return files.filter((_, i) => i % total === index - 1);
}

function filterByModule(files, name) {
  const targets = MODULE_PATHS[name];
  if (!targets) return [];
  return files.filter((f) =>
    targets.some((t) =>
      f
        .toLowerCase()
        .replace(specsDir.toLowerCase(), '')
        .replace(/^[\\/]/, '')
        .startsWith(t.toLowerCase()),
    ),
  );
}

async function generateLcov(jsonPath) {
  const report = JSON.parse(await readFile(jsonPath, 'utf-8'));

  const files = new Map(); // file path -> { lines: Map<line, hitCount> }

  for (const feature of report.features ?? []) {
    for (const scenario of feature.scenarios ?? []) {
      for (const step of scenario.steps ?? []) {
        if (step.result?.status !== 'passed') continue;
        const match = (step.location?.file ?? '').match(/specs\/(.+)\.ts$/);
        if (!match) continue;
        const filePath = join(root, match[1]);
        const line = step.location?.line;
        if (!line) continue;
        if (!files.has(filePath)) files.set(filePath, new Map());
        const lines = files.get(filePath);
        lines.set(line, (lines.get(line) ?? 0) + 1);
      }
    }
  }

  let lcov = '';
  let idx = 0;
  for (const [filePath, lines] of files) {
    idx++;
    lcov += `TSF:\n`;
    lcov += `TN:${idx}\n`;
    lcov += `SF:${filePath}\n`;
    let hitLines = 0;
    let totalLines = 0;
    for (const [line, hits] of lines) {
      totalLines = Math.max(totalLines, line);
      lcov += `DA:${line},${hits}\n`;
      if (hits > 0) {
        hitLines++;
      }
    }
    // NF is total number of lines, not the max line number
    lcov += `NF:${totalLines}\n`;
    lcov += `FNDA:${hitLines},${filePath}\n`;
    lcov += `FN:${filePath}\n`;
    lcov += `end_of_record\n`;
  }
  return lcov;
}

// ── CLI parsing ────────────────────────────────────────────────────

function parseFlags(argv) {
  const flags = {
    parallel: 0,
    shard: null,
    tags: null,
    module: null,
    lcov: false,
    quiet: false,
    silent: false,
  };
  let i = 2;
  while (i < argv.length) {
    const a = argv[i];
    if (a === '--parallel' && argv[i + 1] && /^[1-9]\d*$/.test(argv[i + 1])) {
      flags.parallel = parseInt(argv[i + 1], 10);
      i += 2;
    } else if (a === '--shard' && argv[i + 1] && /^[\d]+\/[\d]+$/.test(argv[i + 1])) {
      flags.shard = argv[i + 1];
      i += 2;
    } else if (a === '--tags' && argv[i + 1]) {
      flags.tags = argv[i + 1];
      i += 2;
    } else if (a === '--module' && argv[i + 1]) {
      flags.module = argv[i + 1].toLowerCase();
      i += 2;
    } else if (a === '--lcov') {
      flags.lcov = true;
      i++;
    } else if (a === '--quiet') {
      flags.quiet = true;
      i++;
    } else if (a === '--silent') {
      flags.silent = true;
      i++;
    } else {
      i++;
    }
  }
  return flags;
}

// ── Main ───────────────────────────────────────────────────────────

// Resolve cucumber CLI from installed node_modules (CWD must be root)
const cucumberBin = join(
  __dirname,
  '..',
  'node_modules',
  '@cucumber',
  'cucumber',
  'bin',
  'cucumber.js',
);

async function main() {
  const flags = parseFlags(process.argv);

  // 1. Gather all feature files
  const allFeatures = await listFeatureFiles(specsDir);

  // 2. Apply filters
  let filtered = flags.module ? filterByModule(allFeatures, flags.module) : allFeatures;
  if (filtered.length === 0) {
    if (flags.module) {
      console.error(
        `Error: no features found for module "${flags.module}". Known: ${Object.keys(MODULE_PATHS).join(', ')}`,
      );
    } else if (flags.shard) {
      // Empty shard: no-op, not an error (allows parallel CI shards where
      // some workers get no files due to modular distribution).
      console.log('No feature files matched shard; skipping.');
      process.exit(0);
    }
    console.error('Error: no feature files to run');
    process.exit(1);
  }
  if (flags.shard) {
    const [idxStr, totalStr] = flags.shard.split('/');
    filtered = shard(filtered, parseInt(idxStr, 10), parseInt(totalStr, 10));
  }
  if (filtered.length === 0) {
    if (flags.shard) {
      console.log('No feature files matched shard; skipping.');
      process.exit(0);
    }
    console.error('Error: no feature files to run');
    process.exit(1);
  }

  // 3. Relative paths for cucumber
  const featurePaths = filtered.map((f) => f.replace(root + sep, ''));

  // 4. Build cucumber args
  // CWD: root ensures relative --require paths resolve correctly.
  // Parallel workers (worker_threads) on Windows inherit a broken CWD
  // from Cucumber 13.x — disable to avoid tsx resolution failures.
  const cucumberCli = [
    // Config file (lives in specs/, use relative so CWD resolution works)
    '--config',
    'specs/cucumber.json',
    // TypeScript loader must come before any TS require
    '--require-module',
    'tsx',
    // World + hooks + support  (relative paths resolved against CWD=repo root)
    '--require',
    'specs/support/bdd-setup.ts',
    '--require',
    'specs/support/hooks.ts',
    '--require',
    'specs/support/bdd-fixture-helpers.ts',
    // Domain step definitions (auto-glob)
    '--require',
    'specs/step-definitions/**/*.ts',
    // Explicitly load game-resolution steps (glob may miss subdirs on CI)
    '--require',
    'specs/step-definitions/game-resolution/*.ts',
    // BDD bridge helpers
    '--require',
    'apps/worker/tests/bdd-helpers.ts',
    // Tags filter (matches cucumber.json but passed explicitly for reliability)
    '--tags',
    '(@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @auth-siwe or @auth-deposit or @auth-withdraw or @chess or @game-resolution) and not @skip',
    // Format config
    '--format',
    'progress',
    '--format',
    'json:reports/cucumber-report.json',
    '--format',
    'html:reports/cucumber-report.html',
    '--format',
    'junit:reports/cucumber-results.xml',
    // Filtered features
    ...featurePaths,
    // Tags override
    ...(flags.tags ? ['--tags', flags.tags] : []),
  ];

  // NOTE: --parallel is intentionally disabled on Windows (worker_threads CWD
  // bug). For CI parallelism use the CI's own parallelism:
  //   node scripts/run-bdd.mjs --shard 1/4
  //   node scripts/run-bdd.mjs --shard 2/4
  //   node scripts/run-bdd.mjs --shard 3/4
  //   node scripts/run-bdd.mjs --shard 4/4

  // 5. Execute Cucumber
  // Cucumber 13.x on Windows may not exit cleanly after all tests pass (open
  // handles from health servers, timers, or worker_threads internals).
  // Use timeout: 60s hard limit. If Cucumber hangs, check the report and
  // force-exit if tests passed.
  const TIMEOUT_MS = process.env.BDD_CUCUMBER_TIMEOUT_MS
    ? parseInt(process.env.BDD_CUCUMBER_TIMEOUT_MS, 10)
    : 60 * 1000;
  const result = spawnSync('node', [cucumberBin, ...cucumberCli], {
    cwd: root,
    stdio: flags.quiet ? 'pipe' : 'inherit',
    shell: false,
    env: { ...process.env, WORKER_LOG_LEVEL: flags.silent ? 'off' : undefined },
    timeout: TIMEOUT_MS,
  });

  // If spawnSync returned via timeout (Cucumber hung), check the report.
  // If all tests passed, treat as success despite the hang.
  if (result.error && result.error.code === 'ETIMEDOUT') {
    console.error(`Cucumber did not exit within ${TIMEOUT_MS / 1000}s — checking report…`);
    try {
      const raw = JSON.parse(
        readFileSyncSync(join(root, 'reports', 'cucumber-report.json'), 'utf-8'),
      );
      // The Cucumber JSON report is always a top-level array of feature objects.
      // Each feature has an `elements` array of scenario objects.
      // Each scenario has a `steps` array with result.status.
      const stats = { passed: 0, failed: 0, unverified: 0 };
      if (Array.isArray(raw)) {
        for (const feat of raw) {
          for (const sc of feat?.elements ?? []) {
            // Scenario-level: use result.status on the scenario itself
            if (sc?.result?.status === 'passed') stats.passed++;
            if (sc?.result?.status === 'failed') stats.failed++;
            if (['undefined', 'pending', 'ambiguous'].includes(sc?.result?.status))
              stats.unverified++;
            // Also count individual steps for thoroughness
            for (const st of sc?.steps ?? []) {
              if (st.result?.status === 'passed') stats.passed++;
              if (st.result?.status === 'failed') stats.failed++;
              if (['undefined', 'pending', 'ambiguous'].includes(st.result?.status))
                stats.unverified++;
            }
          }
        }
      }
      const total = stats.passed + stats.failed;
      if (stats.unverified > 0) {
        console.error(
          'Report has ' + stats.unverified + ' undefined/pending steps - exiting with failure.',
        );
        process.exit(1);
      } else if (total > 0 && stats.failed === 0) {
        console.error(`All ${stats.passed} tests passed — exiting successfully.`);
        process.exit(0);
      } else if (stats.failed > 0) {
        console.error(`Report has ${stats.failed} failed steps — exiting with failure.`);
      }
    } catch (err) {
      console.error('Report check failed:', err.message);
    }
    process.exit(1);
  }

  // 6. Post-run: LCOV
  if (flags.lcov) {
    const reportPath = join(root, 'reports', 'cucumber-report.json');
    const covDir = join(root, 'reports', 'bdd-coverage');
    try {
      await mkdir(covDir, { recursive: true });
      const lcov = await generateLcov(reportPath);
      await writeFile(join(covDir, 'coverage.lcov'), lcov);
      console.log(`LCOV report written to ${join(covDir, 'coverage.lcov')}`);
    } catch (err) {
      console.error('LCOV generation failed:', err.message);
      process.exitCode = 1;
    }
  }

  // 6. Post-run: parallel pass-rate check
  if (flags.parallel > 0) {
    try {
      const report = JSON.parse(
        await readFile(join(root, 'reports', 'cucumber-report.json'), 'utf-8'),
      );
      const stats = report.stats ?? {};
      const total = (stats.passed ?? 0) + (stats.failed ?? 0);
      const passRate = total > 0 ? (stats.passed ?? 0) / total : 0;
      if (passRate < 0.9) {
        console.error(
          `FAIL: Parallel BDD pass rate is ${Math.round(passRate * 100)}% (threshold: 90%)`,
        );
        process.exit(1);
      }
    } catch (err) {
      console.error('Pass-rate check failed (missing report?):', err.message);
    }
  }

  // Ensure subprocess output is fully flushed before exit.
  // The setTimeout(0) ensures stdout/stderr buffers are processed, and after
  // the event loop is idle, we force-exit to avoid handle-leak hangs on Windows.
  process.on('exit', () => {
    /* NOP — force-exit ensures all cleanup skipped */
  });
  process.exit(result.status ?? 1);
}

main().catch((err) => {
  console.error('BDD runner failed:', err);
  process.exit(1);
});
