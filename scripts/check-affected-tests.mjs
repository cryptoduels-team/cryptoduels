#!/usr/bin/env node

/**
 * Affected-tests gate for the CryptoDuels monorepo.
 *
 * Runs only the tests impacted by what is being pushed, to compensate for the
 * CI-quota freeze that blocks pre-merge test signal (docs/runbooks/ci-runners.md).
 *
 * Pure decision layer (exported, unit-tested) is separated from the execution
 * layer so the gate can be tested offline without git or npm tooling.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORK_DIR = process.cwd();

/** Read all of stdin as UTF-8. Returns '' when stdin is not piped. */
function readStdin() {
  try {
    // readFileSync(0, 'utf8') drains the descriptor and returns a string on both
    // POSIX and Windows. The previous call — readSync(0) — was invalid: fs.readSync
    // REQUIRES a buffer argument, so it threw a TypeError, node exited non-zero, and
    // the pre-push hook read that as a test failure and blocked every push with a
    // misleading "fix test failures" message instead of failing open.
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

/** Map a path prefix to a package key. */
const PACKAGE_MAP = [
  { prefix: 'apps/web/', key: 'web' },
  { prefix: 'apps/worker/', key: 'worker' },
  { prefix: 'packages/shared/', key: 'shared' },
  { prefix: 'contracts/', key: 'contracts' },
];

/** Files that never affect tests (ignored paths). */
const IGNORED_PATTERNS = [
  /^\.github\//,
  /^docs\//,
  /^\.pi\//,
  /^specs\//,
  /^tests\//,
  /^subgraph\//,
  /\.md$/,
  /\.mdx$/,
  /^\.husky\//,
  /^commitlint\.config\./,
  /^biome\.json/,
  /^tsconfig\.json$/,
  /^turbo\.json$/,
  /^\.prettierrc/,
  /^\.eslintrc/,
  /^\.gitignore$/,
  /^\.dockerignore$/,
  /^Dockerfile/,
  /^\.env/,
  /^SECURITY\.md$/,
  /^CODE_OF_CONDUCT\.md$/,
  /^CONTRIBUTING\.md$/,
  /^README/,
  /^CHANGELOG/,
  /^LICENSE/,
  /^pnpm-workspace\.ya?ml$/,
  /^package\.json$/,
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /\.gitattributes$/,
  /\.editorconfig$/,
  /jest\.config\./,
  /vite\.config\./,
  /postcss\.config\./,
  /tailwind\.config\./,
  /\.commitlintrc/,
];

// ---------------------------------------------------------------------------
// Pure decision layer
// ---------------------------------------------------------------------------

/**
 * Parse pre-push stdin into an array of ref descriptors.
 *
 * Protocol: `<local ref> <local sha> <remote ref> <remote sha>` per line.
 * Blank lines are skipped. An all-zeros remote sha signals a new branch (or
 * a deleted ref when the local sha is also all-zeros).
 *
 * @param {string} stdinText — raw stdin from git pre-push hook.
 * @returns {{ localRef: string, localSha: string, remoteRef: string, remoteSha: string, isNewBranch: boolean, isDelete: boolean }[]}
 */
export function parsePrePushStdin(stdinText) {
  const lines = stdinText.split('\n');
  const refs = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '') continue;

    const parts = trimmed.split(/\s+/);
    if (parts.length < 4) continue; // malformed — skip silently

    const [localRef, localSha, remoteRef, remoteSha] = parts;

    refs.push({
      localRef,
      localSha,
      remoteRef,
      remoteSha,
      isNewBranch: remoteSha === '0'.repeat(40),
      isDelete: localSha === '0'.repeat(40),
    });
  }

  return refs;
}

/**
 * Classify a list of file paths into package buckets.
 *
 * @param {string[]} files — list of repo-relative paths (e.g. from git diff).
 * @returns {{ web: string[], worker: string[], shared: string[], contracts: string[], ignored: string[] }}
 */
export function classifyChangedFiles(files) {
  const result = { web: [], worker: [], shared: [], contracts: [], ignored: [] };

  for (const file of files) {
    const matched = PACKAGE_MAP.find((p) => file.startsWith(p.prefix));
    if (matched) {
      result[matched.key].push(file);
    } else if (isIgnoredPath(file)) {
      result.ignored.push(file);
    } else {
      // Unknown path — treat as ignored rather than blocking the push.
      result.ignored.push(file);
    }
  }

  return result;
}

/**
 * Build an ordered plan of test steps from classified changed files.
 *
 * Rules:
 * - web changes → vitest related <web-paths + shared-paths> in apps/web
 * - worker changes → vitest related <worker-paths + shared-paths> in apps/worker
 * - shared changes → vitest related <shared-paths> in packages/shared
 *   plus escalation steps in web and worker (shared impacts both consumers).
 * - contract changes → full hardhat test suite in contracts/.
 * - Nothing affected → empty plan.
 *
 * @param {{ web: string[], worker: string[], shared: string[], contracts: string[], ignored: string[] }} changed
 * @returns {{ pkg: string, label: string, cwd: string, command: string[] }[]}
 */
/**
 * Rewrite a repo-root-relative path into a POSIX path relative to a package
 * directory. `vitest related` resolves its arguments against the process cwd,
 * NOT the repository root, so a root-relative path passed from a package cwd
 * matches nothing and the run silently finds no tests.
 *
 *   apps/web/src/x.ts        + apps/web        → src/x.ts
 *   packages/shared/src/y.ts + apps/web        → ../../packages/shared/src/y.ts
 */
function toPackagePath(rootRelative, pkgDir) {
  const rel = path.posix.relative(pkgDir, rootRelative);
  return rel === '' ? '.' : rel;
}

/** Build one `vitest related` step for a package. */
function relatedStep(pkg, pkgDir, files, changedCount) {
  return {
    pkg,
    label: `vitest related — ${changedCount} file(s) changed`,
    cwd: `${WORK_DIR}/${pkgDir}`,
    command: [
      'pnpm',
      'exec',
      'vitest',
      'related',
      '--run',
      ...files.map((f) => toPackagePath(f, pkgDir)),
    ],
  };
}

export function buildPlan(changed) {
  const steps = [];

  // Contracts: any contract file triggers the full suite (fund-related — ~22s).
  if (changed.contracts.length > 0) {
    steps.push({
      pkg: 'contracts',
      label: `hardhat test — ${changed.contracts.length} contract file(s) changed`,
      cwd: `${WORK_DIR}/contracts`,
      command: ['pnpm', 'exec', 'hardhat', 'test'],
    });
  }

  // Shared: a shared change is transitive by definition — it can break its
  // consumers without any consumer file being touched, so every consumer gets
  // a related run with the shared paths rewritten into its own cwd.
  if (changed.shared.length > 0) {
    steps.push(relatedStep('shared', 'packages/shared', changed.shared, changed.shared.length));
    steps.push(relatedStep('web', 'apps/web', changed.shared, changed.shared.length));
    steps.push(relatedStep('worker', 'apps/worker', changed.shared, changed.shared.length));
  }

  // Web / worker: the changed package files plus any changed shared files.
  if (changed.web.length > 0) {
    steps.push(
      relatedStep('web', 'apps/web', [...changed.web, ...changed.shared], changed.web.length),
    );
  }
  if (changed.worker.length > 0) {
    steps.push(
      relatedStep(
        'worker',
        'apps/worker',
        [...changed.worker, ...changed.shared],
        changed.worker.length,
      ),
    );
  }

  return steps;
}

/**
 * Detect Vitest's "No test files found" message.
 *
 * Vitest prints this when `vitest related <paths>` is run and none of the
 * provided paths have an associated test file. When this happens, the caller
 * should escalate to the full suite.
 *
 * @param {string} output
 * @returns {boolean}
 */
export function isNoTestsFound(output) {
  // Vitest 5 prints "No test files found, exiting with code 0": the exit code is
  // 0, so this TEXT is the only signal that a package that changed produced no
  // test run at all. Guard the type too — the caller may hand us undefined.
  return typeof output === 'string' && /No test files found/.test(output);
}

/**
 * Check if a path should be ignored entirely.
 *
 * @param {string} path
 * @returns {boolean}
 */
function isIgnoredPath(path) {
  return IGNORED_PATTERNS.some((re) => re.test(path));
}

// ---------------------------------------------------------------------------
// Git plumbing helpers
// ---------------------------------------------------------------------------

/**
 * List changed files from a commit range using git diff --name-only.
 *
 * @param {string} range — e.g. "origin/main..HEAD" or "abc..def".
 * @returns {string[] | null} list of changed paths, or null if git fails.
 */
function gitDiffNameOnly(range) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', range], {
      encoding: 'utf8',
      cwd: WORK_DIR,
    }).trim();
    return out ? out.split('\n').filter(Boolean) : [];
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Execution layer
// ---------------------------------------------------------------------------

/**
 * Execute a single step, escalating to the full suite if vitest related
 * finds no test files.
 *
 * @param {{ pkg: string, label: string, cwd: string, command: string[] }} step
 * @returns {{ ok: boolean, output: string, escalated?: boolean }}
 */
function executeStep(step) {
  const { command, cwd } = step;
  const isRelated = command.includes('related');

  try {
    // Capture instead of `stdio: 'inherit'`: the escalation decision needs the
    // text, because Vitest 5 exits 0 when `related` matches no test file — an
    // inherit-ed stream left the decision blind and a changed package ended the
    // gate PASSing without running anything. Captured output is re-emitted.
    const output = execFileSync(command[0], command.slice(1), {
      encoding: 'utf8',
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      // A suite that emits wide structured logs (the worker prints thousands of
      // JSON lines) blows past execFileSync's default 1 MiB maxBuffer, which
      // KILLS the child — and a killed child reads exactly like a failing test.
      // Measured: the worker suite passes standalone in 8.7 s but the gate
      // reported FAIL until this was raised.
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120_000, // 2-minute safety valve
    });

    if (isRelated && isNoTestsFound(output)) {
      console.error(
        '  ⚠  No test files found for the related query — escalating to the full suite.',
      );
      return executeFullSuite(step);
    }

    if (output) process.stdout.write(output);
    return { ok: true, output };
  } catch (err) {
    const combined = `${err.stdout ?? ''}${err.stderr ?? ''}`;

    // Same escalation on the failure path (a file that no test imports).
    if (isRelated && isNoTestsFound(combined)) {
      console.error(
        '  ⚠  No test files found for the related query — escalating to the full suite.',
      );
      return executeFullSuite(step);
    }

    if (combined) process.stderr.write(combined);
    return { ok: false, output: combined || err.message };
  }
}

/**
 * Run the full test suite for a package (escalation path).
 *
 * @param {{ pkg: string, cwd: string, label: string }} step
 * @returns {{ ok: boolean, output: string }}
 */
/**
 * The command that runs a package's FULL suite. Used when `vitest related`
 * selects no test file for a package that did change — a package that changed
 * must never end the gate with "0 tests run".
 *
 * @param {string} pkg — one of web | worker | shared | contracts
 * @returns {string[]} argv
 */
export function fullSuiteCommand(pkg) {
  // `pnpm exec` rather than `npx`: execFileSync does not go through a shell, and
  // on Windows `npx` is `npx.cmd` — spawning it raises ENOENT and the gate then
  // reports a bogus test failure. `pnpm` resolves as a real executable on every
  // platform and is what the other steps already use.
  if (pkg === 'contracts') return ['pnpm', 'exec', 'hardhat', 'test'];
  return ['pnpm', 'exec', 'vitest', 'run'];
}

function executeFullSuite(step) {
  const { pkg, cwd } = step;
  const fullCmd = fullSuiteCommand(pkg);

  console.error(`  → Running full suite for ${pkg} (${fullCmd.join(' ')})…`);

  try {
    const output = execFileSync(fullCmd[0], fullCmd.slice(1), {
      encoding: 'utf8',
      cwd,
      stdio: 'inherit',
      timeout: 300_000, // 5-minute safety valve for full suites
    });

    return { ok: true, output, escalated: true };
  } catch (err) {
    return { ok: false, output: err.stdout || err.message, escalated: true };
  }
}

/**
 * Run the full plan, collecting results and printing a summary line.
 *
 * @param {{ pkg: string, label: string, cwd: string, command: string[] }[]} plan
 * @returns {boolean} — true if every step passed.
 */
function runPlan(plan) {
  let allOk = true;

  for (const step of plan) {
    process.stdout.write(`[${step.pkg}] ${step.label} … `);

    const result = executeStep(step);
    const status = result.ok ? 'PASS' : 'FAIL';
    console.log(status);

    if (!result.ok) {
      allOk = false;
    }
  }

  return allOk;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);

  // --- Dry-run mode ---
  if (args.includes('--dry-run')) {
    const plan = resolvePlan(args);
    if (plan.length === 0) {
      console.log('Nothing to verify (no source files affected).');
    } else {
      console.log('Affected-tests plan (dry-run):');
      for (const step of plan) {
        console.log(`  [${step.pkg}] ${step.label}`);
        console.log(`    cwd: ${step.cwd}`);
        console.log(`    cmd: ${step.command.join(' ')}`);
      }
    }
    process.exit(0);
  }

  // --- Resolve the plan ---
  const plan = resolvePlan(args);

  if (plan.length === 0) {
    console.log('Nothing to verify (no source files affected).');
    process.exit(0);
  }

  // --- Run ---
  console.log('Running affected-tests gate…\n');

  const startTime = Date.now();
  const ok = runPlan(plan);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`\nAffected-tests gate: ${ok ? 'PASS' : 'FAIL'} (${elapsed}s)`);
  process.exit(ok ? 0 : 1);
}

/**
 * Build the plan from CLI args.
 *
 * Strategies (in order):
 * 1. --files <paths…> → use provided paths directly.
 * 2. --range <base>..<head> → git diff --name-only.
 * 3. stdin (pre-push mode) → parse refs → git diff for each ref.
 *
 * @param {string[]} args
 * @returns {{ pkg: string, label: string, cwd: string, command: string[] }[]}
 */
function resolvePlan(args) {
  let files = null;

  // Check --files
  const filesIdx = args.indexOf('--files');
  if (filesIdx !== -1 && args.length > filesIdx + 1) {
    files = args.slice(filesIdx + 1);
  }

  // Check --range
  const rangeIdx = args.indexOf('--range');
  if (files === null && rangeIdx !== -1 && args.length > rangeIdx + 1) {
    files = gitDiffNameOnly(args[rangeIdx + 1]);
    if (files === null) {
      console.error('ERROR: git diff failed for range — cannot determine affected files.');
      process.exit(1);
    }
  }

  // Pre-push mode (stdin)
  if (files === null) {
    const stdinText = readStdin();
    const refs = parsePrePushStdin(stdinText);

    if (refs.length === 0) {
      return []; // empty stdin → nothing to verify
    }

    // Deduplicate ranges (same as TruffleHog pattern).
    const seenRanges = new Set();
    const allFiles = new Set();

    for (const ref of refs) {
      if (ref.isDelete) continue; // nothing to check on delete

      // New branch: use origin/main..HEAD as fallback.
      let range;
      if (ref.isNewBranch) {
        try {
          const originHead = execFileSync('git', ['rev-parse', '--verify', 'origin/main'], {
            encoding: 'utf8',
            cwd: WORK_DIR,
          }).trim();
          range = `${originHead}..${ref.localSha}`;
        } catch {
          console.error(
            'WARNING: origin/main not available — cannot determine affected files for new branch.',
          );
          console.error('WARNING: skipping affected-tests gate (fail-open).');
          return [];
        }
      } else {
        const rangeKey = `${ref.remoteSha}..${ref.localSha}`;
        if (seenRanges.has(rangeKey)) {
          continue;
        }
        seenRanges.add(rangeKey);
        range = rangeKey;
      }

      const diffFiles = gitDiffNameOnly(range);
      if (diffFiles === null) {
        console.error(`WARNING: git diff failed for ${range} — falling back to origin/main..HEAD.`);
        try {
          const originHead = execFileSync('git', ['rev-parse', '--verify', 'origin/main'], {
            encoding: 'utf8',
            cwd: WORK_DIR,
          }).trim();
          const fallback = gitDiffNameOnly(`${originHead}..HEAD`);
          if (fallback) {
            for (const f of fallback) allFiles.add(f);
          }
        } catch {
          console.error(
            'WARNING: origin/main unavailable — skipping affected-tests gate (fail-open).',
          );
          return [];
        }
      } else {
        for (const f of diffFiles) allFiles.add(f);
      }
    }

    files = [...allFiles];
  }

  if (files.length === 0) {
    return [];
  }

  const classified = classifyChangedFiles(files);
  return buildPlan(classified);
}

// Run CLI when executed directly (not imported).
if (import.meta.main) {
  main();
}
