/**
 * ci-local.stages.test.mjs — pins on the ci-local gate's stage table.
 *
 * Run: node --test scripts/ci-local.stages.test.mjs. Covers: the frozen
 * stage table (structural projection, commands, ADR-0039 fuse pins), the
 * workspace enumeration guard, the Foundry/Hardhat output-dir disjointness
 * the forge group relies on, and the --list glue. The gate runs this suite
 * itself as the gate-pins stage, so an edit that weakens the table fails
 * the gate.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditWorkspacePackages } from './ci-local.mjs';
import { DEFAULT_FALLBACK_CMD, STAGES } from './ci-local.stages.mjs';

const REPO_ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));

const byName = (name) => STAGES.find((s) => s.name === name);

// One `pnpm ls -r --json` call shared by the two enumeration tests.
let workspacePackagesCache;
function workspacePackages() {
  if (workspacePackagesCache === undefined) {
    const out = execFileSync('pnpm', ['ls', '-r', '--json', '--depth', '-1'], {
      encoding: 'utf8',
      cwd: REPO_ROOT,
    });
    workspacePackagesCache = JSON.parse(out);
  }
  return workspacePackagesCache;
}

// Non-vitest suites have no coverage instrumentation in this repo: each must
// be named here with its dedicated stage (subgraph: codegen && build &&
// node --import tsx --test), or the enumeration guard passes it through
// silently.
const NON_VITEST_SUITES = ['@cryptoduels/subgraph'];

/** The exact stage table the pin asserts — data, not logic. */
const EXPECTED_STAGES = [
  {
    name: 'type-check',
    cwd: '.',
    cmd: 'pnpm -w turbo run type-check',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'lint',
    cwd: '.',
    cmd: 'pnpm biome check .',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'layers',
    cwd: '.',
    cmd: 'node scripts/check-layer-imports.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'test-hygiene',
    cwd: '.',
    cmd: 'node scripts/check-test-hygiene.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'adr-per',
    cwd: '.',
    cmd: 'node --test scripts/check-adr-per.test.mjs && node scripts/check-adr-per.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'gate-pins',
    cwd: '.',
    cmd: 'node --test scripts/ci-local.stages.test.mjs scripts/check-operator-nonce.test.mjs scripts/check-coordinator-parity.test.mjs scripts/check-comments.test.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'verify-reports',
    cwd: '.',
    cmd: 'node --test scripts/check-verify-reports.test.mjs && node scripts/check-verify-reports.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'comment-budget',
    cwd: '.',
    cmd: 'node scripts/check-comments.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'text-floor',
    cwd: '.',
    cmd: 'node --test scripts/check-text-floor.test.mjs && node --test scripts/check-text-floor.test.r2.mjs && node scripts/check-text-floor.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'operator-nonce',
    cwd: '.',
    cmd: 'node scripts/check-operator-nonce.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'env-sync',
    cwd: '.',
    cmd: 'node --test scripts/check-env-sync.test.mjs && node scripts/check-env-sync.mjs && node scripts/check-env-format.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'alerts',
    cwd: '.',
    cmd: 'node --test scripts/check-alert-contract.test.mjs scripts/sync-axiom-monitors.test.mjs scripts/lib/is-main.test.mjs && node scripts/check-alert-contract.mjs',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'redis-keyspace',
    cwd: '.',
    cmd: 'pnpm test:redis-keyspace',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'web-tests',
    cwd: '.',
    cmd: 'pnpm --filter web test:coverage',
    linux: false,
    group: 'tests',
    fallbackCmd: null,
  },
  {
    name: 'worker-tests',
    cwd: '.',
    cmd: 'pnpm --filter worker test:coverage',
    linux: false,
    group: 'tests',
    fallbackCmd: null,
  },
  {
    name: 'shared-tests',
    cwd: '.',
    cmd: 'pnpm --filter @cryptoduels/shared test:coverage',
    linux: false,
    group: 'tests',
    fallbackCmd: null,
  },
  {
    name: 'property-tests',
    cwd: '.',
    cmd: 'pnpm --filter worker test:property',
    linux: false,
    group: 'tests',
    fallbackCmd: null,
  },
  {
    name: 'bundle-gate',
    cwd: '.',
    cmd: 'pnpm test:bundle',
    linux: false,
    group: 'tests',
    fallbackCmd: null,
  },
  {
    name: 'contracts',
    cwd: 'contracts',
    cmd: 'pnpm hardhat test',
    linux: false,
    group: 'hardhat',
    fallbackCmd: 'pnpm exec hardhat test --no-compile',
  },
  {
    name: 'coordinator-parity',
    cwd: '.',
    cmd: 'node scripts/check-coordinator-parity.mjs',
    linux: false,
    group: 'hardhat',
    fallbackCmd: null,
  },
  {
    name: 'forge',
    cwd: 'contracts',
    cmd: 'forge test',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'contracts-coverage',
    cwd: '.',
    cmd: 'pnpm --filter @cryptoduels/contracts test:coverage',
    linux: false,
    group: 'forge',
    fallbackCmd: null,
  },
  {
    name: 'slither',
    cwd: 'contracts',
    cmd: 'slither . --fail-high --exclude-dependencies',
    linux: true,
    group: null,
    fallbackCmd: null,
  },
  {
    name: 'subgraph',
    cwd: 'subgraph',
    cmd: 'pnpm run codegen && pnpm run build && node --import tsx --test tests-node/game-name.test.ts',
    linux: false,
    group: null,
    fallbackCmd: null,
  },
];

// --- stage table -------------------------------------------------------

describe('stage table — fused per-package coverage (ADR-0039)', () => {
  test('the full structural projection of every stage is pinned', () => {
    // One deepEqual over name, cwd, cmd, linux, group and fallbackCmd for
    // every stage in declaration order: a typo on any structural field —
    // including the exact command — of any stage fails the pin.
    assert.deepEqual(
      STAGES.map((s) => ({
        name: s.name,
        cwd: s.cwd,
        cmd: s.cmd,
        linux: s.linux,
        group: s.group ?? null,
        fallbackCmd: s.fallbackCmd ?? null,
      })),
      EXPECTED_STAGES,
    );
  });

  test('the web and worker suites run instrumented and serialized', () => {
    // The vitest suites serialize: concurrent runs bound the same port.
    assert.equal(byName('web-tests').cmd, 'pnpm --filter web test:coverage');
    assert.equal(byName('worker-tests').cmd, 'pnpm --filter worker test:coverage');
  });

  test('shared-tests runs the shared instrumented suite', () => {
    assert.equal(byName('shared-tests').cmd, 'pnpm --filter @cryptoduels/shared test:coverage');
  });

  test('contracts-coverage restores contracts forge coverage to the gate', () => {
    assert.equal(
      byName('contracts-coverage').cmd,
      'pnpm --filter @cryptoduels/contracts test:coverage',
    );
  });

  test('there is no standalone coverage stage', () => {
    assert.equal(byName('coverage'), undefined, 'the aggregate coverage stage must be gone');
  });

  test('the contracts fallback command is pinned and no fallback uses npx', () => {
    // pnpm exec resolves the workspace-pinned binary; npx would fetch its own.
    assert.equal(DEFAULT_FALLBACK_CMD, 'pnpm exec hardhat test --no-compile');
    for (const s of STAGES) {
      assert.ok(
        !s.fallbackCmd?.includes('npx'),
        `stage ${s.name} fallback must not use npx: ${s.fallbackCmd}`,
      );
    }
  });

  test('no stage forces a task or runs an uninstrumented test:run', () => {
    // The gate's vitest suites run instrumented only (test:coverage):
    // test:run stays a dev-loop command, outside the table.
    for (const s of STAGES) {
      assert.ok(!s.cmd.includes('--force'), `stage ${s.name} must not use --force: ${s.cmd}`);
      assert.ok(
        !/test:run\b/.test(s.cmd),
        `stage ${s.name} must not run uninstrumented test:run: ${s.cmd}`,
      );
    }
  });

  test('every instrumented workspace package is covered by a stage', () => {
    // Enumeration guard: the root's test scripts are turbo passthroughs, not a
    // package suite — the root must be seen and excluded, so a pnpm
    // output-shape drift returning [] is a RED, not a silent green. Non-vitest
    // suites have no coverage instrumentation in this repo: they are pinned
    // separately against the NON_VITEST_SUITES allowlist (dedicated stage).
    const packages = workspacePackages();
    assert.ok(packages.length > 0, 'pnpm ls returned no packages — output shape drift');

    const report = auditWorkspacePackages(REPO_ROOT, packages, STAGES);
    assert.ok(report.seenRoot, 'the root entry must be seen and excluded');
    assert.equal(
      report.missingInstrumented.length,
      0,
      `vitest packages without a test:coverage script — add the script: ` +
        report.missingInstrumented.join(', '),
    );
    assert.equal(
      report.uncovered.length,
      0,
      `test:coverage packages with no stage: ${report.uncovered.join(', ')}`,
    );
  });

  test('a test:run-only vitest package is flagged, not silently skipped', () => {
    // Regression: a vitest package with only test/test:run must land in
    // missingInstrumented — the guard must not skip a package whose suite
    // has no test:coverage script. Fixture workspace.
    const dir = mkdtempSync(join(tmpdir(), 'audit-fixture-'));
    const pkgPath = join(dir, 'pkg');
    mkdirSync(pkgPath, { recursive: true });
    writeFileSync(
      join(pkgPath, 'package.json'),
      JSON.stringify({
        name: 'fixture-pkg',
        scripts: { test: 'vitest', 'test:run': 'vitest run' },
        devDependencies: { vitest: '^5.1.0' },
      }),
    );
    // vitest in `dependencies` (not devDependencies) counts as a vitest suite.
    const pkg2Path = join(dir, 'pkg2');
    mkdirSync(pkg2Path, { recursive: true });
    writeFileSync(
      join(pkg2Path, 'package.json'),
      JSON.stringify({
        name: 'fixture-pkg2',
        scripts: { test: 'vitest' },
        dependencies: { vitest: '^5.1.0' },
      }),
    );

    try {
      const report = auditWorkspacePackages(
        dir,
        [
          { name: 'fixture-root', path: '.' },
          { name: 'fixture-pkg', path: 'pkg' },
          { name: 'fixture-pkg2', path: 'pkg2' },
        ],
        STAGES,
      );
      assert.deepEqual(report.missingInstrumented, ['fixture-pkg', 'fixture-pkg2']);
      assert.deepEqual(report.uncovered, []);
      assert.equal(report.seenRoot, true, 'the root entry must be seen');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('non-vitest test packages are allowlisted with a dedicated stage', () => {
    // A new non-vitest test package must either gain test:coverage (vitest)
    // or land in NON_VITEST_SUITES with its dedicated stage — it cannot pass
    // the enumeration guard silently. A removed package leaves a stale
    // allowlist entry, which is RED too.
    const packages = workspacePackages();
    const report = auditWorkspacePackages(REPO_ROOT, packages, STAGES);

    const unlisted = report.nonVitestSuites.filter((name) => !NON_VITEST_SUITES.includes(name));
    assert.equal(
      unlisted.length,
      0,
      `non-vitest test packages not allowlisted — add test:coverage (vitest) or add the package to NON_VITEST_SUITES with a dedicated stage: ${unlisted.join(', ')}`,
    );
    const workspaceNames = new Set(packages.map((p) => p.name));
    const stale = NON_VITEST_SUITES.filter((name) => !workspaceNames.has(name));
    assert.equal(
      stale.length,
      0,
      `stale NON_VITEST_SUITES entries — the package is gone: ${stale.join(', ')}`,
    );
  });

  test('the stage table is frozen — the gate cannot be mutated in flight', () => {
    assert.throws(() => {
      STAGES.push({});
    }, TypeError);
    assert.throws(() => {
      STAGES[0].cmd = 'x';
    }, TypeError);
  });

  test('foundry and hardhat write to disjoint output dirs', () => {
    // Why the forge group is not the tests group: forge test and forge
    // coverage share Foundry's out dir, which must stay clear of hardhat's
    // artifacts/ and cache/.
    const toml = readFileSync(join(REPO_ROOT, 'contracts', 'foundry.toml'), 'utf8');
    const match = toml.match(/^out\s*=\s*"(.+)"$/m);
    assert.ok(match, 'foundry.toml must set a top-level out dir');
    const foundryOut = match[1];
    assert.ok(
      foundryOut.startsWith('out-'),
      `foundry out=${foundryOut} must be prefixed out- to stay disjoint from hardhat`,
    );
    assert.notEqual(foundryOut, 'artifacts', 'foundry out must not be hardhat artifacts/');
    assert.notEqual(foundryOut, 'cache', 'foundry out must not be hardhat cache/');
  });
});

// --- CLI glue -----------------------------------------------------------

describe('CLI glue (--list, --only)', () => {
  test('prints the run/skip classification and exits 0', () => {
    // execFileSync throws on a non-zero exit: reaching the asserts proves 0.
    const out = execFileSync('node', ['scripts/ci-local.mjs', '--list'], {
      encoding: 'utf8',
      cwd: REPO_ROOT,
    });
    assert.match(out, /type-check\s+RUN/, 'a runnable stage must print RUN');
    if (!process.platform.startsWith('linux')) {
      assert.match(out, /slither\s+SKIPPED/, 'the Linux-only stage must print SKIPPED');
      assert.ok(out.includes('Linux-only stage'), 'the skip line must name the Linux-only reason');
    }
  });

  // Spawns the CLI and collects { code, stdout, stderr }; a bounded wait so a
  // regression that runs the full gate cannot hang the test.
  async function runCli(args) {
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, ['scripts/ci-local.mjs', ...args], { cwd: REPO_ROOT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    const code = await new Promise((resolveCode, rejectCode) => {
      const t = setTimeout(
        () => rejectCode(new Error(`CLI did not exit fast — stdout: ${stdout}\nstderr: ${stderr}`)),
        5000,
      );
      t.unref();
      child.on('close', (c) => {
        clearTimeout(t);
        resolveCode(c);
      });
    });
    return { code, stdout, stderr };
  }

  test('--only without a value exits 2 instead of running the full gate', async () => {
    // A valueless --only (trailing or --only=) must error like an unknown
    // stage name: silently running the full gate when the flag was meant to
    // narrow it is the opposite of the flag's job.
    const trailing = await runCli(['--only']);
    assert.equal(trailing.code, 2, 'a trailing --only must exit 2');
    assert.match(trailing.stderr, /--only/, 'the error must name the --only usage');

    const empty = await runCli(['--only=']);
    assert.equal(empty.code, 2, '--only= with an empty value must exit 2');
    assert.match(empty.stderr, /--only/, 'the error must name the --only usage');
  });
});
