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
import { auditWorkspacePackages, STAGES } from './ci-local.mjs';

const REPO_ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));

const byName = (name) => STAGES.find((s) => s.name === name);

// Non-vitest suites have no coverage instrumentation in this repo: each must
// be named here with its dedicated stage (subgraph: codegen && build &&
// node --import tsx --test), or the enumeration guard passes it through
// silently.
const NON_VITEST_SUITES = ['@cryptoduels/subgraph'];

// --- stage table -------------------------------------------------------

describe('stage table — fused per-package coverage (ADR-0039)', () => {
  test('the full structural projection of every stage is pinned', () => {
    // One deepEqual over name, cwd, linux, group and fallbackCmd for every
    // stage in declaration order: a typo on any structural field of any
    // stage fails the pin.
    assert.deepEqual(
      STAGES.map((s) => ({
        name: s.name,
        cwd: s.cwd,
        linux: s.linux,
        group: s.group ?? null,
        fallbackCmd: s.fallbackCmd ?? null,
      })),
      [
        { name: 'type-check', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'lint', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'layers', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'test-hygiene', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'gate-pins', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'alerts', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'redis-keyspace', cwd: '.', linux: false, group: null, fallbackCmd: null },
        { name: 'web-tests', cwd: '.', linux: false, group: 'tests', fallbackCmd: null },
        { name: 'worker-tests', cwd: '.', linux: false, group: 'tests', fallbackCmd: null },
        { name: 'shared-tests', cwd: '.', linux: false, group: 'tests', fallbackCmd: null },
        { name: 'property-tests', cwd: '.', linux: false, group: 'tests', fallbackCmd: null },
        { name: 'bundle-gate', cwd: '.', linux: false, group: 'tests', fallbackCmd: null },
        {
          name: 'contracts',
          cwd: 'contracts',
          linux: false,
          group: null,
          fallbackCmd: 'pnpm exec hardhat test --no-compile',
        },
        { name: 'forge', cwd: 'contracts', linux: false, group: null, fallbackCmd: null },
        { name: 'contracts-coverage', cwd: '.', linux: false, group: 'forge', fallbackCmd: null },
        { name: 'slither', cwd: 'contracts', linux: true, group: null, fallbackCmd: null },
        { name: 'subgraph', cwd: 'subgraph', linux: false, group: null, fallbackCmd: null },
      ],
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
    assert.equal(byName('contracts').fallbackCmd, 'pnpm exec hardhat test --no-compile');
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
    const out = execFileSync('pnpm', ['ls', '-r', '--json', '--depth', '-1'], {
      encoding: 'utf8',
      cwd: REPO_ROOT,
    });
    const packages = JSON.parse(out);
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
    // The R2 finding: the old guard `if (!scripts['test:coverage']) continue;`
    // left a package with only test/test:run outside the gate, and the
    // no-test:run pin made covering it impossible. Fixture workspace: a new
    // vitest package without test:coverage must land in missingInstrumented.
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

    try {
      const report = auditWorkspacePackages(
        dir,
        [
          { name: 'fixture-root', path: '.' },
          { name: 'fixture-pkg', path: 'pkg' },
        ],
        STAGES,
      );
      assert.deepEqual(report.missingInstrumented, ['fixture-pkg']);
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
    const out = execFileSync('pnpm', ['ls', '-r', '--json', '--depth', '-1'], {
      encoding: 'utf8',
      cwd: REPO_ROOT,
    });
    const packages = JSON.parse(out);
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
    assert.equal(STAGES[0].cmd, 'pnpm -w turbo run type-check');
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

// --- CLI --list ---------------------------------------------------------

describe('CLI --list', () => {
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
});
