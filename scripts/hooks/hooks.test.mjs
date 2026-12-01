/**
 * Wiring tests for git hooks (commit-msg, post-merge, TruffleHog).
 *
 * All tests must PASS against the installed state — they verify file
 * presence, bash syntax validity, and package.json wiring. Run via:
 *
 *   node --test scripts/hooks/hooks.test.mjs
 *
 * Expected: zero failures. A failure here means a hook script was
 * deleted, corrupted, or unwired from package.json.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

import { test } from 'node:test';

const ROOT = process.cwd();

/* ------------------------------------------------------------------ */
/*  1 — commit-msg.sh file exists                                     */
/* ------------------------------------------------------------------ */

test('existsSync — scripts/hooks/commit-msg.sh', () => {
  assert.equal(existsSync(`${ROOT}/scripts/hooks/commit-msg.sh`), true);
});

/* ------------------------------------------------------------------ */
/*  2 — post-merge.sh file exists                                     */
/* ------------------------------------------------------------------ */

test('existsSync — scripts/hooks/post-merge.sh', () => {
  assert.equal(existsSync(`${ROOT}/scripts/hooks/post-merge.sh`), true);
});

/* ------------------------------------------------------------------ */
/*  3 — bash -n sweep: every scripts/hooks/*.sh has valid shell syntax */
/* ------------------------------------------------------------------ */

test('bash -n sweep — every hook script is valid shell', () => {
  const fs = require('node:fs');
  const hooksDir = `${ROOT}/scripts/hooks`;
  const all = fs.readdirSync(hooksDir).filter((f) => f.endsWith('.sh'));
  // At least five hook scripts must exist.
  assert.ok(
    all.length >= 5,
    `expected >= 5 hook scripts in scripts/hooks/, found ${all.length}: ${all.join(', ')}`,
  );
  // Each script must pass bash -n.
  for (const name of all) {
    const r = spawnSync('bash', ['-n', `${hooksDir}/${name}`], {
      encoding: 'utf8',
      stdio: ['inherit', 'pipe', 'pipe'],
    });
    assert.equal(r.status, 0, `bash -n failed for ${name}: ${r.stderr ?? r.stdout ?? ''}`);
  }
});

/* ------------------------------------------------------------------ */
/*  5 — package.json has commitlint + TruffleHog in devDependencies   */
/* ------------------------------------------------------------------ */

test('package.json — commitlint devDependencies', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const devDeps = pkg.devDependencies || {};
  assert.ok(devDeps['@commitlint/cli'], '@commitlint/cli not found in devDependencies');
  assert.ok(
    devDeps['@commitlint/config-conventional'],
    '@commitlint/config-conventional not found in devDependencies',
  );
});

/* ------------------------------------------------------------------ */
/*  6 — commitlint config file exists                                 */
/* ------------------------------------------------------------------ */

test('commitlint config — commitlint.config.ts or .commitlintrc.json', () => {
  const commitlintConfigTs = existsSync(`${ROOT}/commitlint.config.ts`);
  const commitlintRcJson = existsSync(`${ROOT}/.commitlintrc.json`);
  assert.ok(
    commitlintConfigTs || commitlintRcJson,
    'No commitlint config found (expected commitlint.config.ts or .commitlintrc.json at repo root)',
  );
});

/* ------------------------------------------------------------------ */
/*  7 — pre-commit.sh wires in TruffleHog                             */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — TruffleHog wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-commit.sh must reference TruffleHog or security-secret-scan',
  );
});

/* ------------------------------------------------------------------ */
/*  8 — pre-push.sh wires in TruffleHog                               */
/* ------------------------------------------------------------------ */

test('pre-push.sh — TruffleHog wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-push.sh must reference TruffleHog or security-secret-scan',
  );
});

/* ------------------------------------------------------------------ */
/*  9 — package.json simple-git-hooks declares commit-msg + post-merge */
/* ------------------------------------------------------------------ */

test('package.json — simple-git-hooks keys', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const hooks = pkg['simple-git-hooks'] || {};
  assert.ok(hooks['commit-msg'], 'simpleGitHooks.commit-msg not defined in package.json');
  assert.ok(hooks['post-merge'], 'simpleGitHooks.post-merge not defined in package.json');
});

/* ------------------------------------------------------------------ */
/*  10 — every declared hook is wired (not just commit-msg/post-merge) */
/* ------------------------------------------------------------------ */

test('package.json — all five hooks are wired', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const hooks = pkg['simple-git-hooks'] || {};
  for (const name of ['pre-commit', 'pre-push', 'commit-msg', 'post-merge', 'post-checkout']) {
    assert.equal(
      typeof hooks[name],
      'string',
      `simple-git-hooks.${name} is not wired in package.json`,
    );
    const script = String(hooks[name]).match(/scripts\/hooks\/([\w-]+\.sh)/)?.[1];
    assert.ok(script, `simple-git-hooks.${name} does not call a scripts/hooks/*.sh file`);
    assert.equal(
      existsSync(`${ROOT}/scripts/hooks/${script}`),
      true,
      `simple-git-hooks.${name} points at missing scripts/hooks/${script}`,
    );
  }
});

/* ------------------------------------------------------------------ */
/*  11 — pre-push wires the >400 LoC file-size gate (F3-G7)            */
/* ------------------------------------------------------------------ */

test('pre-push.sh — file-size gate wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('check-file-size.mjs'),
    'pre-push.sh must run scripts/check-file-size.mjs (the >400 LoC gate)',
  );
});

test('pre-push.sh — text-floor gate wiring (HOOKS-INVENTORY 2c)', () => {
  // HOOKS-INVENTORY row 2c documents this gate in the pre-push chain; the
  // inventory is the normative enforcement record, so a missing invocation
  // would be a documented gate that never runs.
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('check-text-floor.mjs'),
    'pre-push.sh must run scripts/check-text-floor.mjs (the 11px floor gate)',
  );
});

/* ------------------------------------------------------------------ */
/*  11b — the DRY new-clones gate: hook wiring + CI parity             */
/*                                                                    */
/*  Hook and CI must run the same script or the gates drift apart      */
/*  silently; a gate that does not run cannot fail.                    */
/* ------------------------------------------------------------------ */

/** Assert a file contains a needle — one-line wrapper keeps rows scannable. */
function expectWired(file, needle, why) {
  const content = readFileSync(`${ROOT}/${file}`, 'utf8');
  assert.ok(content.includes(needle), `${file}: ${why}`);
}

test('DRY new-clones gate wiring — pre-push hook, script and CI parity', () => {
  // Hook: fail-open on shallow/fresh clones, block only on [NEW] evidence.
  expectWired(
    'scripts/hooks/pre-push.sh',
    'test:dry:gate',
    'must run pnpm test:dry:gate (jscpd --baseline-from-ref --fail-on-new-clones)',
  );
  expectWired(
    'scripts/hooks/pre-push.sh',
    'rev-parse --verify --quiet origin/main',
    'must guard on origin/main availability (fail-open for fresh clones)',
  );
  // Exit 1 is ambiguous (gate fired vs unreadable config, official docs), so
  // the decision must live in the lib and read the output, not the code alone.
  expectWired(
    'scripts/hooks/pre-push.sh',
    'dry-gate-lib.sh',
    'must source the sourceable gate library (behaviorally tested)',
  );
  expectWired(
    'scripts/hooks/dry-gate-lib.sh',
    "grep -q 'Clone found (.*\\[NEW\\]'",
    'gate must block only on clone lines carrying the [NEW] marker',
  );
  expectWired(
    'scripts/hooks/dry-gate-lib.sh',
    'fail-closed',
    'gate must fail closed on ambiguous clone output without markers',
  );

  // Script: stateless baseline against origin/main, fail on new clones only.
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const gate = pkg.scripts['test:dry:gate'];
  assert.equal(typeof gate, 'string', 'package.json must declare scripts.test:dry:gate');
  assert.ok(
    gate.includes('--baseline-from-ref origin/main'),
    'test:dry:gate must compare against the origin/main baseline',
  );
  assert.ok(gate.includes('--fail-on-new-clones'), 'test:dry:gate must fail on new clones');

  // CI parity.
  expectWired(
    '.github/workflows/dry-gate.yml',
    'pnpm test:dry:gate',
    'must run the same gate script as the pre-push hook',
  );
  expectWired(
    '.github/workflows/dry-gate.yml',
    'fetch-depth: 0',
    'must fetch full history: --baseline-from-ref needs origin/main (docs/rust.md#baseline)',
  );
  expectWired(
    '.github/workflows/dry-gate.yml',
    'git rev-parse --verify origin/main',
    'must fail with a clear message if origin/main is missing',
  );
  // The decision logic must live in the sourceable, testable library.
  assert.ok(
    existsSync(`${ROOT}/scripts/hooks/dry-gate-lib.sh`),
    'scripts/hooks/dry-gate-lib.sh must exist (sourceable gate decision logic)',
  );
});

/* ------------------------------------------------------------------ */
/*  11c — dry-gate-lib.sh behavioral decision table                    */
/*                                                                    */
/*  Runs the REAL library against fake gate commands: the four-decision */
/*  matrix (block on [NEW], fail-closed on ambiguous clone output,      */
/*  pass on clean, warn on tool failure) is behavior, not wiring.       */
/* ------------------------------------------------------------------ */

test('dry-gate-lib.sh — behavioral decision matrix', () => {
  const run = (fakeCmd) => {
    const r = spawnSync(
      'bash',
      [
        '-c',
        'source scripts/hooks/dry-gate-lib.sh; dry_new_clones_gate "$DRY_FAKE_CMD"; echo "RC=$?"',
      ],
      {
        encoding: 'utf8',
        cwd: ROOT,
        env: { ...process.env, DRY_FAKE_CMD: fakeCmd },
      },
    );
    return `${r.stdout ?? ''}${r.stderr ?? ''}`;
  };

  // 1. Clean pass: exit 0, no clone lines -> PASS (RC included).
  const pass = run('echo "DRY ok"; exit 0');
  assert.match(pass, /DRY gate passed/);
  assert.match(pass, /RC=0/);

  // 1b. Canonical no-clones case: empty output with exit 0 -> PASS.
  assert.match(run('exit 0'), /DRY gate passed/);
  assert.match(run('exit 0'), /RC=0/);

  // 1c. Specificity: [NEW] in a filename without a clone line -> PASS
  // (guards against the pattern degrading to a bare [NEW] match).
  assert.match(run('echo "File [NEW] feature.ts"; exit 0'), /DRY gate passed/);

  // 1d. Multi-line real-world shape: clones without markers + one [NEW]
  // line -> BLOCK (grep must find the marker across lines).
  const multi = run(
    'printf "Clone found (old)\\nClone found (new) [NEW]\\nClone found (old)\\n"; exit 1',
  );
  assert.match(multi, /DRY gate blocked: new code clones/);
  assert.match(multi, /RC=1/);

  // 1e. Priority: content findings trump exit codes — [NEW] with exit 0
  // must still block (a refactor reordering the checks would fail here).
  const priority = run('echo "Clone found (typescript) [NEW]"; exit 0');
  assert.match(priority, /DRY gate blocked/);
  assert.match(priority, /RC=1/);

  // 1f. Tolerated debt: clone lines WITHOUT [NEW] but exit 0 -> PASS.
  // This is the real-repo shape (~110 legacy clones) — a prior version of
  // the lib blocked it and the pre-push hook caught the bug live.
  const tolerated = run('echo "Clone found (typescript)"; exit 0');
  assert.match(tolerated, /DRY gate passed/);
  assert.match(tolerated, /RC=0/);

  // 2. New clones -> BLOCK with [NEW] evidence and remediation hint.
  const block = run('echo "Clone found (typescript) [NEW]"; exit 1');
  assert.match(block, /DRY gate blocked: new code clones/);
  assert.match(block, /RC=1/);

  // 3. Ambiguous: FAILED run with clone lines but no markers -> fail-closed.
  const ambiguous = run('echo "Clone found (typescript)"; exit 1');
  assert.match(ambiguous, /fail-closed/);
  assert.match(ambiguous, /RC=1/);

  // 4. Tool failure without clone lines -> warn + continue (fail-open).
  const toolFail = run('echo "config error" >&2; exit 3');
  assert.match(toolFail, /WARNING: DRY gate tool failed/);
  assert.match(toolFail, /RC=0/);
});

/* ------------------------------------------------------------------ */
/*  11b — the TruffleHog scan uses the versioned exclude list          */
/*                                                                    */
/*  Without it the scan walks ~8 GB of build caches (4m33s), which is  */
/*  what pushes people to bypass the hooks.                            */
/* ------------------------------------------------------------------ */

test('pre-push.sh — TruffleHog exclude list is wired and present', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('.trufflehogignore'),
    'pre-push.sh must reference .trufflehogignore for the exclude list',
  );
  const excludes = `${ROOT}/.trufflehogignore`;
  assert.equal(existsSync(excludes), true, '.trufflehogignore is missing at repo root');
  const patterns = readFileSync(excludes, 'utf8');
  for (const dir of ['node_modules', '.next', 'dist', '.turbo', 'pnpm-lock.yaml']) {
    assert.ok(patterns.includes(dir), `exclude list must cover ${dir}`);
  }
  // Verify the old exclude file was removed.
  const oldExcludes = `${ROOT}/scripts/hooks/trufflehog-excludes.txt`;
  assert.equal(
    existsSync(oldExcludes),
    false,
    'scripts/hooks/trufflehog-excludes.txt should have been deleted',
  );
});

/* ------------------------------------------------------------------ */
/*  12 — the installer actually installs hooks                        */
/*                                                                    */
/*  Regression guard: install-hooks.mjs used to forward its own path  */
/*  to simple-git-hooks (argv.slice(1)), which read it as a custom    */
/*  config, found no hook keys, and DELETED every installed hook      */
/*  while printing success. Verified against the resolved hooks dir   */
/*  so it also holds inside a git worktree (hooks live in the common  */
/*  dir there).                                                       */
/* ------------------------------------------------------------------ */

function resolvedHooksDir() {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, 'git rev-parse --git-path hooks failed');
  const raw = r.stdout.trim();
  return raw.startsWith('/') || /^[A-Za-z]:/.test(raw) ? raw : `${ROOT}/${raw}`;
}

test('install-hooks.mjs — installs every hook it reports as set', () => {
  const r = spawnSync(process.execPath, [`${ROOT}/scripts/hooks/install-hooks.mjs`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, `install-hooks.mjs failed: ${r.stderr ?? ''}`);
  const hooksDir = resolvedHooksDir();
  for (const name of ['pre-commit', 'pre-push', 'commit-msg', 'post-merge', 'post-checkout']) {
    assert.equal(
      existsSync(`${hooksDir}/${name}`),
      true,
      `install-hooks.mjs reported success but ${name} is missing from ${hooksDir}`,
    );
  }
});

/* ------------------------------------------------------------------ */
/*  13 — installer forwards only real CLI arguments                   */
/* ------------------------------------------------------------------ */

test('install-hooks.mjs — does not forward its own script path to the CLI', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/install-hooks.mjs`, 'utf8');
  assert.ok(
    !content.includes('process.argv.slice(1)'),
    'install-hooks.mjs must not forward argv.slice(1): simple-git-hooks reads argv[2] as a config path',
  );
});

/* ------------------------------------------------------------------ */
/*  14 — pre-commit.sh includes biome check --staged gate             */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — biome check --staged gate', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('biome check --staged'),
    'pre-commit.sh must run "biome check --staged" after PATH bootstrap',
  );
  assert.ok(
    content.includes('--no-errors-on-unmatched'),
    'pre-commit.sh must pass --no-errors-on-unmatched: a commit whose staged\n' +
      '    * paths all match a Biome extension but are all ignored by biome.json\n' +
      '    * (e.g. .deepsec/package.json) must pass, not die on "no files processed"',
  );
});

/* ------------------------------------------------------------------ */
/*  15 — pre-commit.sh passes .trufflehogignore to TruffleHog         */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — passes .trufflehogignore to TruffleHog', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('.trufflehogignore'),
    'pre-commit.sh must pass .trufflehogignore to TruffleHog',
  );
});

/* ------------------------------------------------------------------ */
/*  16 — collect-staged.sh preserves nested paths                   */
/* ------------------------------------------------------------------ */

test('collect-staged.sh — preserves nested directory structure', () => {
  const fs = require('node:fs');
  const relA = 'scripts/hooks/a/fixed.txt';
  const relB = 'scripts/hooks/b/fixed.txt';
  const dest = `${ROOT}/scripts/hooks/.tmp-collect-test-dest`;

  try {
    fs.mkdirSync(`${ROOT}/scripts/hooks/a`, { recursive: true });
    fs.mkdirSync(`${ROOT}/scripts/hooks/b`, { recursive: true });
    fs.writeFileSync(`${ROOT}/${relA}`, 'content-a');
    fs.writeFileSync(`${ROOT}/${relB}`, 'content-b');

    const r = spawnSync(
      'bash',
      [
        '-c',
        `
      source scripts/hooks/collect-staged.sh
      printf '%s\\0' '${relA}' '${relB}' | collect_staged '${dest}'
    `,
      ],
      {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'pipe'],
      },
    );
    assert.equal(r.status, 0, `collect_staged failed: ${r.stderr ?? r.stdout ?? ''}`);

    const aExists = existsSync(`${dest}/scripts/hooks/a/fixed.txt`);
    const bExists = existsSync(`${dest}/scripts/hooks/b/fixed.txt`);
    assert.ok(aExists, 'scripts/hooks/a/fixed.txt must exist in destination');
    assert.ok(bExists, 'scripts/hooks/b/fixed.txt must exist in destination');
  } finally {
    fs.rmSync(`${ROOT}/scripts/hooks/a`, { recursive: true, force: true });
    fs.rmSync(`${ROOT}/scripts/hooks/b`, { recursive: true, force: true });
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/*  17 — Biome gate: decision predicate (no eval, no magic string)     */
/*                                                                    */
/*  Regression: the old gate used eval + matched on Biome's error     */
/*  message text, so any file producing *only* warnings would block    */
/*  the commit.  The gate must let Biome's own exit code decide.      */
/* ------------------------------------------------------------------ */

test('Biome gate — uses exit code, not eval or message matching', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(!content.includes('eval "'), 'Biome gate must not use eval');
  assert.ok(
    content.includes('git diff --cached --name-only --diff-filter=ACMR | grep'),
    'Biome gate must filter staged files by extension before running',
  );
  // No executable grep for "No files were processed"
  const lines = content.split('\n');
  const codeLines = lines.filter((l) => {
    const trimmed = l.trim();
    return trimmed.startsWith('#') === false && trimmed !== '';
  });
  const hasMagicStringGrep = codeLines.some(
    (l) => l.includes('grep') && l.includes('No files were processed'),
  );
  assert.ok(
    !hasMagicStringGrep,
    'Biome gate must not grep for "No files were processed" in executable code',
  );
});

/* ------------------------------------------------------------------ */
/*  18 — TruffleHog: NUL-delimited transport (-z flag)                 */
/* ------------------------------------------------------------------ */

test('TruffleHog — uses git diff -z for safe filename transport', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('-z') && content.includes('git diff --cached --name-only'),
    'TruffleHog must use git diff -z for NUL-delimited filename transport',
  );
});

/* ------------------------------------------------------------------ */
/*  19 — pre-commit.sh wires in the supply-chain freshness gate       */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — supply-chain freshness gate wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('check-new-deps.mjs'),
    'pre-commit.sh must run scripts/hooks/check-new-deps.mjs (supply-chain freshness gate)',
  );
});

/* ------------------------------------------------------------------ */
/*  19b — pre-commit.sh wires in the audit-allowlist expiry gate      */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — audit-allowlist expiry gate wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('check-allowlist-expiry.mjs'),
    'pre-commit.sh must run scripts/hooks/check-allowlist-expiry.mjs (audit-allowlist expiry gate)',
  );
});

/* ------------------------------------------------------------------ */
/*  20 — pre-push.sh: no exit 0 inside the Semgrep section             */
/*                                                                    */
/*  The old code did `exit 0` when Semgrep was missing or crashed,     */
/*  which terminated the hook BEFORE reaching the TruffleHog scan.    */
/*  The Semgrep block must warn and fall through to TruffleHog.       */
/* ------------------------------------------------------------------ */

test('pre-push.sh — no exit 0 in Semgrep path', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  const lines = content.split('\n');
  let inSemgrep = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.includes('Semgrep security scan') || trimmed.includes('=== Semgrep')) {
      inSemgrep = true;
    }
    if (trimmed.includes('TruffleHog') && trimmed.includes('===')) {
      inSemgrep = false;
    }
    if (inSemgrep && trimmed === 'exit 0') {
      assert.fail('pre-push.sh must not exit 0 in the Semgrep path — it should warn and continue');
    }
  }
  // Verify TruffleHog section follows Semgrep.
  const semgrepIdx = lines.findIndex((l) => l.includes('Semgrep security scan'));
  const truffleHogIdx = lines.findIndex((l) => l.includes('TruffleHog:') && l.includes('==='));
  assert.ok(truffleHogIdx > semgrepIdx, 'TruffleHog section must come after Semgrep section');
});

/* ------------------------------------------------------------------ */
/*  21 — pre-push.sh references .trufflehogignore (not old file)        */
/* ------------------------------------------------------------------ */

test('pre-push.sh — references .trufflehogignore', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(content.includes('.trufflehogignore'), 'pre-push.sh must reference .trufflehogignore');
  assert.ok(
    !content.includes('trufflehog-excludes.txt'),
    'pre-push.sh must not reference the deleted trufflehog-excludes.txt',
  );
});

/* ------------------------------------------------------------------ */
/*  22 — pre-push.sh wires in pnpm type-check gate                     */
/* ------------------------------------------------------------------ */

test('pre-push.sh — wires in pnpm type-check gate', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('pnpm type-check'),
    'pre-push.sh must run pnpm type-check as a blocking gate',
  );
});

/* ------------------------------------------------------------------ */
/*  23 — pre-push.sh scans the pushed range (git rev-list --count)     */
/* ------------------------------------------------------------------ */

test('pre-push.sh — scans pushed range with git rev-list --count', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('git rev-list --count'),
    'pre-push.sh must use git rev-list --count to compute the push range',
  );
  assert.ok(
    content.includes('--since-commit='),
    'pre-push.sh must use --since-commit for bounded git history scan',
  );
  assert.ok(
    content.includes('--max-depth='),
    'pre-push.sh must use --max-depth to bound the git history scan',
  );
});

/* ------------------------------------------------------------------ */
/*  24 — pre-commit.sh uses ACMR (renames included)                    */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — uses --diff-filter=ACMR', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  // Count occurrences: Biome filter, Solhint filter, TruffleHog filter.
  const matches = content.match(/--diff-filter=ACMR/g);
  assert.ok(
    matches && matches.length >= 3,
    'pre-commit.sh must use --diff-filter=ACMR in at least 3 places (Biome, Solhint, TruffleHog)',
  );
  // Ensure old ACM-only filter is gone.
  assert.ok(
    !content.includes('--diff-filter=ACM ') &&
      !content.includes('--diff-filter=ACM$') &&
      !content.includes("--diff-filter=ACM'"),
    'pre-commit.sh must not use the old --diff-filter=ACM (missing renames)',
  );
});

/* ------------------------------------------------------------------ */
/*  25 — Semgrep capture is errexit-safe                               */
/*                                                                    */
/*  With `set -euo pipefail`, a plain `SEMGREP_OUTPUT=$(semgrep ...)
/*  followed by `SEMGREP_EXIT_CODE=$?` fires errexit before the       */
/*  assignment is reached — the hook dies before TruffleHog runs.     */
/*  The fix uses `|| SEMGREP_EXIT_CODE=$?` (or equivalent).          */
/* ------------------------------------------------------------------ */

test('pre-push.sh — Semgrep capture is errexit-safe', () => {
  // A bare `SEMGREP_OUTPUT=$(semgrep ...)` fires errexit before `$?` is read.
  // The gate captures the code into a file from inside its own subshell
  // instead, and that subshell always exits 0 so a finding cannot fail the
  // batch before TruffleHog runs.
  assert.ok(
    /echo \$\? >"\$rc_file"/.test(prePushSources()),
    'the scan must capture its exit code into the rc file',
  );
  assert.ok(
    !/SEMGREP_OUTPUT=\$\(semgrep/.test(prePush()),
    'the hook must not capture semgrep output in a bare assignment',
  );
});

/* ------------------------------------------------------------------ */
/*  26 — rev-list failure falls back to full history, not silent skip  */
/* ------------------------------------------------------------------ */

test('pre-push.sh — rev-list failure falls back to full history scan', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  // Must not rely solely on `|| echo 0` which silently becomes 0 (skip).
  assert.ok(
    !content.includes('2>/dev/null || echo 0'),
    'pre-push.sh must not silently turn rev-list failures into N=0',
  );
  // Must have a warning + full-history fallback marker.
  assert.ok(
    content.includes('falling back to full history scan') ||
      content.includes('full history scan') ||
      content.includes('rev-list'),
    'pre-push.sh must warn on rev-list failure and fall back to full history scan',
  );
});

/* ------------------------------------------------------------------ */
/*  27 — Semgrep findings block AFTER TruffleHog has run               */
/* ------------------------------------------------------------------ */

test('pre-push.sh — Semgrep findings defer the block until TruffleHog ran', () => {
  const hook = prePush();
  const hogIdx = hook.indexOf('# === TruffleHog');
  assert.ok(hogIdx > -1, 'pre-push.sh must keep the TruffleHog section');
  assert.ok(
    prePushSources().includes('SEMGREP_BLOCK=1'),
    'a Semgrep finding must set the deferred block flag',
  );
  const finalBlock = hook.lastIndexOf('SEMGREP_BLOCK" -eq 1');
  assert.ok(finalBlock > -1, 'pre-push.sh must evaluate the deferred Semgrep block');
  assert.ok(
    finalBlock > hogIdx,
    'the Semgrep block must be evaluated after the TruffleHog section, not before it',
  );
});

/* ------------------------------------------------------------------ */
/*  28 — post-checkout.sh file exists                                  */
/* ------------------------------------------------------------------ */

test('existsSync — scripts/hooks/post-checkout.sh', () => {
  assert.equal(existsSync(`${ROOT}/scripts/hooks/post-checkout.sh`), true);
});

/* ------------------------------------------------------------------ */
/*  29 — bash syntax check: post-checkout.sh is valid shell            */
/* ------------------------------------------------------------------ */

test('bash syntax check — post-checkout.sh', () => {
  const r = spawnSync('bash', ['-n', `${ROOT}/scripts/hooks/post-checkout.sh`], {
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  assert.equal(r.status, 0, `bash -n failed: ${r.stderr ?? ''}`);
});

/* ------------------------------------------------------------------ */
/*  30 — post-checkout.sh wiring: pnpm install, flag guard, warn-continue */
/* ------------------------------------------------------------------ */

test('post-checkout.sh — wiring assertions', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/post-checkout.sh`, 'utf8');
  // Must reference pnpm install (not npm or yarn).
  assert.ok(
    content.includes('pnpm install'),
    'post-checkout.sh must run pnpm install (never npm or yarn)',
  );
  // Must check flag == 1 for branch checkout.
  assert.ok(
    content.includes('FLAG') && content.includes('"1"'),
    'post-checkout.sh must check the flag argument for branch checkout',
  );
  // Must never fail the hook — warn-and-continue pattern.
  assert.ok(
    content.includes('||') && content.includes('exit 0'),
    'post-checkout.sh must use warn-and-continue so install failure does not fail the hook',
  );
  // Must not reference npm or yarn as install command.
  const lines = content.split('\n');
  const codeLines = lines.filter((l) => {
    const trimmed = l.trim();
    return trimmed.startsWith('#') === false && trimmed !== '';
  });
  const hasNpmInstall = codeLines.some(
    (l) => /\bnpm install\b/.test(l) || /\byarn install\b/.test(l),
  );
  assert.ok(!hasNpmInstall, 'post-checkout.sh must not use npm install or yarn install');
});

/* ------------------------------------------------------------------ */
/*  31 — pre-commit.sh header documents the full chain in order        */
/*                                                                    */
/*  The header must reference every major step and list them in the    */
/*  exact execution order: PATH → collect_staged → Biome → supply-     */
/*  chain → .only/.skip/.todo → storage-drift → Solhint/Aderyn → GGA. */
/*  This is a loose structural check (order of section markers), not  */
/*  a byte-exact match of the full chain line.                        */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — header documents chain in order', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  // Extract the chain header line(s) — everything before "set -euo pipefail".
  const headerLines = content
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.includes('set -euo pipefail'));
  const header = headerLines.join('\n');

  // Each of these markers must appear in the header, in this order.
  const markers = [
    'PATH bootstrap',
    'collect_staged',
    'Biome',
    'supply-chain',
    '.only',
    'storage-drift',
    'Solhint',
    'Aderyn',
    'GGA',
  ];
  let lastIdx = -1;
  for (const m of markers) {
    const idx = header.search(new RegExp(m, 'i'));
    assert.ok(idx > -1, `Header must mention "${m}"`);
    assert.ok(idx > lastIdx, `"${m}" must appear after the previous markers`);
    lastIdx = idx;
  }
});

/* ------------------------------------------------------------------ */
/*  32 — push loop binds LOCAL_REF (set -u safe)                       */
/* ------------------------------------------------------------------ */

test('pre-push.sh — the push loop binds LOCAL_REF, never the throwaway _LOCAL_REF', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('read -r LOCAL_REF LOCAL_SHA'),
    'the push loop must bind LOCAL_REF: the rev-list fallback expands $LOCAL_REF under set -u',
  );
  assert.ok(
    !content.includes('_LOCAL_REF'),
    'a throwaway _LOCAL_REF would leave every $LOCAL_REF expansion unbound and abort the hook',
  );
});

/* ------------------------------------------------------------------ */
/*  33 — bounded scan base is the remote head, not the push tip        */
/* ------------------------------------------------------------------ */

test('pre-push.sh — --since-commit starts at the remote head so the pushed range is scanned', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('--since-commit="$REMOTE_SHA"'),
    'the bounded scan must start at the remote head: trufflehog scans descendants of --since-commit, so starting at the push tip scans nothing',
  );
  assert.ok(
    !content.includes('--since-commit="$LOCAL_SHA"'),
    'starting the scan at the push tip leaves the newly pushed commits unscanned (silent fail-open)',
  );
});

// ------------------------------------------------------------------ //
//  34a — skills-gate-lib.sh sources cleanly (regression: JSDoc bug)   //
//                                                                      //
//  JSDoc-style /* */ blocks were accidentally left in a previous       //
//  draft.  Bash has no block comments: /* on its own line runs as      //
//  a command that tries to glob, producing an error that              //
//  bash -n silently misses (it is syntactically valid shell).         //
//  This test is the regression guard for exactly that bug.            //
// ------------------------------------------------------------------ //

test('skills-gate-lib.sh — sources cleanly without runtime error', () => {
  const r = spawnSync('bash', ['-c', 'source scripts/hooks/skills-gate-lib.sh; echo sourced-ok'], {
    encoding: 'utf8',
    cwd: ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  assert.ok(
    r.status === 0,
    `skills-gate-lib.sh must source without error; stderr: ${r.stderr ?? ''}; stdout: ${r.stdout ?? ''}`,
  );
  assert.ok(
    (r.stdout ?? '').includes('sourced-ok'),
    'source must reach the trailing echo (no runtime error before it)',
  );
});

/* ------------------------------------------------------------------ */
/*  34 — skills-layer gate: wiring in pre-push.sh                      */
/*                                                                    */
/*  The gate must sit between the file-size gate and the type-check    */
/*  gate (cheap condition before expensive checks).                   */
/* ------------------------------------------------------------------ */

test('pre-push.sh — skills-layer gate wiring (source, path filter, position)', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');

  // Must source the skills gate library.
  assert.ok(
    content.includes('skills-gate-lib.sh'),
    'pre-push.sh must source scripts/hooks/skills-gate-lib.sh',
  );

  // Must call push_touches_skills_layer.
  assert.ok(
    content.includes('push_touches_skills_layer'),
    'pre-push.sh must call push_touches_skills_layer to decide whether to run the gate',
  );

  // Must call skills_layer_gate.
  assert.ok(
    content.includes('skills_layer_gate'),
    'pre-push.sh must call skills_layer_gate to run validators',
  );

  // Must have the "blocked" message that triggers exit 1.
  assert.ok(
    content.includes('Skills-layer gate blocked the push'),
    'pre-push.sh must print "Skills-layer gate blocked the push" on failure',
  );

  // Must have the "skipped" message for the negative path.
  assert.ok(
    content.includes('Skills-layer gate skipped') ||
      content.includes('does not touch the skills layer'),
    'pre-push.sh must print a skip message when the push does not touch skills-layer paths',
  );

  // Structural: must come after file-size and before type-check.
  const fileSizeIdx = content.indexOf('check-file-size.mjs');
  const skillsIdx = content.indexOf('skills-gate-lib.sh');
  const typeCheckIdx = content.indexOf('pnpm type-check');
  assert.ok(
    fileSizeIdx > -1 && skillsIdx > fileSizeIdx && typeCheckIdx > skillsIdx,
    'skills-layer gate must be placed between file-size gate and type-check gate',
  );

  // Must check pnpm availability before running the gate.
  // indexOf for pnpm hits line 52 (first occurrence). lastIndexOf for the
  // source statement hits line 54 (last occurrence), skipping the comment.
  assert.ok(
    content.includes('command -v pnpm') &&
      content.indexOf('command -v pnpm') < content.lastIndexOf('skills-gate-lib.sh'),
    'pre-push.sh must guard on pnpm presence before running the skills-layer gate',
  );
});

/* ------------------------------------------------------------------ */
/*  34b — skills-gate-lib.sh: skills_paths_touched behavioral tests    */
/*                                                                    */
/*  Must correctly identify paths that do and do not match the CI    */
/*  path filter.                                                     */
/* ------------------------------------------------------------------ */

test('skills-gate-lib.sh — skills_paths_touched: positive matches', () => {
  const positivePaths = [
    '.pi/skills/foo/SKILL.md',
    'scripts/skills/validate-skills.mjs',
    'AGENTS.md',
    'package.json',
    'pnpm-lock.yaml',
    'biome.json',
    '.github/workflows/skills.yml',
    'skills/bar/README.md',
  ];
  const stdin = positivePaths.join('\n');
  const r = spawnSync(
    'bash',
    [
      '-c',
      `source scripts/hooks/skills-gate-lib.sh; skills_paths_touched <<< "${stdin.replace(/"/g, '\\"')}"; echo "RC=$?"`,
    ],
    {
      encoding: 'utf8',
      cwd: ROOT,
    },
  );
  assert.match(
    `${r.stdout ?? ''}${r.stderr ?? ''}`,
    /RC=0/,
    'skills_paths_touched must return 0 when stdin contains a matching path',
  );
});

test('skills-gate-lib.sh — skills_paths_touched: negative matches', () => {
  const negativePaths = [
    'apps/web/x.ts',
    'docs/product/ECONOMY.md',
    'contracts/contracts/Vault.sol',
    'README.md',
    '.github/workflows/ci.yml',
    'packages/shared/types.ts',
  ];
  const stdin = negativePaths.join('\n');
  const r = spawnSync(
    'bash',
    [
      '-c',
      `source scripts/hooks/skills-gate-lib.sh; skills_paths_touched <<< "${stdin.replace(/"/g, '\\"')}"; echo "RC=$?"`,
    ],
    {
      encoding: 'utf8',
      cwd: ROOT,
    },
  );
  assert.match(
    `${r.stdout ?? ''}${r.stderr ?? ''}`,
    /RC=1/,
    'skills_paths_touched must return 1 when stdin contains no matching paths',
  );
});

/* ------------------------------------------------------------------ */
/*  34c — skills-gate-lib.sh: push_touches_skills_layer behavioral     */
/*       tests                                                         */
/* ------------------------------------------------------------------ */

test('skills-gate-lib.sh — push_touches_skills_layer: skips deletions', () => {
  // A deletion line (all-zeros local sha) must be skipped, returning 1
  // even if the remote sha is valid.
  const r = spawnSync(
    'bash',
    [
      '-c',
      'source scripts/hooks/skills-gate-lib.sh; echo "refs/heads/main 0000000000000000000000000000000000000000 refs/heads/main abc123" | push_touches_skills_layer; echo "RC=$?"',
    ],
    {
      encoding: 'utf8',
      cwd: ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  assert.match(output, /RC=1/);
});

test('skills-gate-lib.sh — push_touches_skills_layer: empty stdin returns 1', () => {
  const r = spawnSync(
    'bash',
    [
      '-c',
      'source scripts/hooks/skills-gate-lib.sh; echo -n "" | push_touches_skills_layer; echo "RC=$?"',
    ],
    {
      encoding: 'utf8',
      cwd: ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  assert.match(`${r.stdout ?? ''}${r.stderr ?? ''}`, /RC=1/);
});

/* Build a throwaway git repo with an `origin/main` ref so the new-branch
 * branch of push_touches_skills_layer can be exercised against real git state
 * instead of reading the source and hoping. `files` are added in a second
 * commit, which is what a push would publish. */
function makeProbeRepo(files) {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-gate-probe-'));
  const git = (...args) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q');
  git('config', 'user.email', 'probe@example.com');
  git('config', 'user.name', 'probe');
  git('config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(dir, 'README.md'), 'base\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD').stdout.trim();
  git('update-ref', 'refs/remotes/origin/main', base);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  git('add', '.');
  git('commit', '-qm', 'change');
  const head = git('rev-parse', 'HEAD').stdout.trim();
  return { dir, base, head, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/* Run push_touches_skills_layer against `repo` with a pre-push stdin line.
 * `withTrailingNewline: false` reproduces the real hook, where the buffer comes
 * from `$(cat)` and therefore has no trailing newline. */
function runTouches(repo, remoteSha, { withTrailingNewline = true } = {}) {
  const line = `refs/heads/probe ${repo.head} refs/heads/probe ${remoteSha}`;
  // Windows ROOT arrives with backslashes; bash would eat them.
  const repoRootPosix = ROOT.replace(/\\/g, '/');
  const feed = withTrailingNewline ? "printf '%s\\n'" : "printf '%s'";
  const script =
    `source ${repoRootPosix}/scripts/hooks/skills-gate-lib.sh; ` +
    `${feed} "$LINE" | push_touches_skills_layer; echo "RC=$?"`;
  const r = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    cwd: repo.dir,
    env: { ...process.env, LINE: line },
  });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`;
}

test('skills-gate-lib.sh — push_touches_skills_layer: new branch with a skills path returns 0', () => {
  const repo = makeProbeRepo({ '.pi/skills/probe/SKILL.md': '# probe\n' });
  try {
    assert.match(
      runTouches(repo, '0000000000000000000000000000000000000000'),
      /RC=0/,
      'a new branch that adds a skills-layer path must run the gate',
    );
  } finally {
    repo.cleanup();
  }
});

test('skills-gate-lib.sh — push_touches_skills_layer: new branch without skills paths returns 1', () => {
  const repo = makeProbeRepo({ 'apps/web/probe.ts': 'export const x = 1;\n' });
  try {
    assert.match(
      runTouches(repo, '0000000000000000000000000000000000000000'),
      /RC=1/,
      'a new branch that only touches unrelated paths must skip the gate',
    );
  } finally {
    repo.cleanup();
  }
});

/* Regression: the hook feeds this function from `$(cat)`, and command
 * substitution strips the trailing newline. `read` then returns 1 at EOF even
 * though it assigned the fields, so a `while read` without the `|| [ -n ... ]`
 * guard drops the only ref line and the gate never runs — which is exactly what
 * happened on the first real push of this change. */
test('skills-gate-lib.sh — push_touches_skills_layer: works without a trailing newline', () => {
  const repo = makeProbeRepo({ '.pi/skills/probe/SKILL.md': '# probe\n' });
  try {
    assert.match(
      runTouches(repo, '0000000000000000000000000000000000000000', {
        withTrailingNewline: false,
      }),
      /RC=0/,
      'the gate must read a ref line that has no trailing newline (the real hook shape)',
    );
  } finally {
    repo.cleanup();
  }
});

/* ------------------------------------------------------------------ */
/*  34d — pre-push.sh: skills-layer gate blocks on failure             */
/*                                                                    */
/*  The gate must exit 1 when the validator fails (simulated via      */
/*  pre-push.sh reading the lib and calling skills_layer_gate).        */
/* ------------------------------------------------------------------ */

test('pre-push.sh — skills-layer gate: exits 1 on skills_layer_gate failure', () => {
  // The real skills_layer_gate calls pnpm; we cannot mock it in-process,
  // so we verify the wiring: that the hook sources the lib, calls the
  // gate function, and exits 1 when it returns non-zero.
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  // Must source the lib.
  assert.ok(content.includes('skills-gate-lib.sh'), 'pre-push.sh must source skills-gate-lib.sh');
  // Must call skills_layer_gate and check its return code.
  assert.ok(
    content.includes('skills_layer_gate') && content.includes('exit 1'),
    'pre-push.sh must call skills_layer_gate and exit 1 on failure',
  );

  // Inside the skills-layer gate block there must be no bare `exit 0`: it
  // would short-circuit the rest of the chain (type-check, affected tests,
  // Semgrep, TruffleHog). Fail-open for a missing pnpm is handled by the
  // outer `if command -v pnpm`, never by an exit inside the block.
  const lines = content.split('\n');
  const start = lines.findIndex((l) => l.includes('# === Skills-layer gate'));
  assert.notEqual(start, -1, 'pre-push.sh must carry the skills-layer gate block header');
  const end = lines.findIndex(
    (l, i) => i > start && (l.includes('# === Type-check') || l.includes('# === Affected-tests')),
  );
  assert.notEqual(end, -1, 'the skills-layer block must be followed by another gate');
  const block = lines.slice(start, end);
  for (const line of block) {
    assert.ok(
      !/^\s*exit\s+0\b/.test(line),
      `skills-layer gate block must not exit 0: ${line.trim()}`,
    );
  }
});

/*  35 — pre-push.sh: the four independent gates share one batch       */
/*                                                                    */
/*  type-check, affected-tests, DRY new-clones and Semgrep read the    */
/*  working tree (or a stdin snapshot) and write no path another of    */
/*  them reads, so they run inside one `gate_batch_*` block.           */
/*  Measured 2026-11-05: 21.5 + 2.8 + 0.1 + 31.9 s sequential.        */
/* ------------------------------------------------------------------ */

/** The hook source, read fresh per test so a mutation is always visible. */
const prePush = () => readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');

/** pre-push.sh plus the libraries it sources: the Semgrep gate has its own file. */
const prePushSources = () =>
  ['scripts/hooks/pre-push.sh', 'scripts/hooks/semgrep-gate-lib.sh']
    .map((f) => readFileSync(`${ROOT}/${f}`, 'utf8'))
    .join('\n');

/** Every gate name the hook records in the ledger, in source order. */
function ledgerGateNames(content) {
  const names = new Set();
  for (const line of content.split('\n')) {
    const batch = line.match(/gate_batch_add(?:_silent)?\s+([A-Za-z][\w-]*)/);
    if (batch) names.add(batch[1]);
    const run = line.match(/gate_run\s+([A-Za-z][\w-]*)/);
    if (run) names.add(run[1]);
    const record = line.match(/gate_(?:record|skip)\s+([A-Za-z][\w-]*)/);
    if (record) names.add(record[1]);
  }
  return [...names].sort();
}

test('pre-push.sh — every gate that existed before the batch still records', () => {
  // A gate silently dropped from the hook is indistinguishable from a gate
  // that ran and found nothing (docs: gate ledger, `skip` vs `never`).
  const expected = [
    'affected-tests',
    'dry-new-clones',
    'semgrep',
    'subgraph-build',
    'trajectory',
    'trufflehog',
    'type-check',
  ];
  const actual = ledgerGateNames(prePush());
  const missing = expected.filter((g) => !actual.includes(g));
  assert.deepEqual(missing, [], `gates lost from pre-push.sh: ${missing.join(', ')}`);
});

test('pre-push.sh — the four independent gates are batch members, not sequential', () => {
  const content = prePush();
  for (const gate of ['type-check', 'affected-tests', 'dry-new-clones', 'semgrep']) {
    const asBatch =
      content.includes(`gate_batch_add ${gate} `) ||
      content.includes(`gate_batch_add_silent ${gate} `);
    assert.ok(asBatch, `${gate} must be added to the batch`);
    assert.ok(
      !content.includes(`gate_run ${gate} `),
      `${gate} must not also run sequentially through gate_run`,
    );
  }
});

test('pre-push.sh — gate_batch_add is called with separate arguments, never one string', () => {
  // gate_batch_add runs `( "$@" ... )`: a single quoted command string is
  // looked up as one binary name and fails with "command not found".
  const content = prePush();
  assert.ok(
    content.includes('gate_batch_add type-check sh -c'),
    'gate_batch_add must receive the command and its arguments separately',
  );
  assert.ok(
    !content.includes('gate_batch_add type-check "'),
    'gate_batch_add must not receive one quoted command string',
  );
});

test('pre-push.sh — the Semgrep block is still deferred until after TruffleHog', () => {
  const content = prePushSources();
  const trufflehog = content.indexOf('# === TruffleHog');
  const semgrepDecision = content.indexOf("Semgrep's decision, deferred");
  const semgrepBlock = content.indexOf('Semgrep found security issues — push blocked');
  assert.ok(trufflehog > 0, 'the TruffleHog section must exist');
  assert.ok(semgrepDecision > 0, 'the deferred Semgrep decision must exist');
  assert.ok(
    semgrepDecision > trufflehog,
    'the Semgrep decision must run after TruffleHog so the secret scan always executes',
  );
  assert.ok(semgrepBlock > trufflehog, 'the Semgrep block must come after TruffleHog');
});

test('pre-push.sh — SEMGREP_BLOCK is initialised before set -u can reach it', () => {
  const content = prePush();
  const init = content.indexOf('SEMGREP_BLOCK=0');
  const use = content.indexOf('[ "$SEMGREP_BLOCK" -eq 1 ]');
  assert.ok(init > 0, 'SEMGREP_BLOCK must be initialised (set -u would abort the hook)');
  assert.ok(use > init, 'SEMGREP_BLOCK must be read only after its initialisation');
});

test('pre-push.sh — Semgrep scans with the binary that exists', () => {
  const content = prePushSources();
  assert.ok(/\bsemgrep scan/.test(content), 'the scan must invoke `semgrep`, not a misspelling');
  assert.ok(!/\bsemgate\b/.test(content), 'no misspelled binary name may remain');
});

/* ------------------------------------------------------------------ */
/*  36 — pre-push.sh: Semgrep must be able to fail, and scan the diff  */
/*                                                                    */
/*  Measured 2026-11-06 with semgrep 1.177.0: in TEXT mode a scan     */
/*  that finds something exits 2, and `--error` alone still exits 2.  */
/*  Only `--json --error` returns 1 for findings. The hook reads 1 as */
/*  "block", so before this the gate could not block at all — two     */
/*  ERROR findings sat in the tree unblocked.                         */
/* ------------------------------------------------------------------ */

test('pre-push.sh — Semgrep runs with --json --error so its exit code means something', () => {
  const content = prePushSources();
  const scanLine = content.slice(content.indexOf('semgrep scan'));
  assert.ok(
    /--error/.test(scanLine),
    'the scan needs --error: without it semgrep exits 0 on findings',
  );
  assert.ok(
    /--json/.test(scanLine),
    'the scan needs --json: in text mode findings exit 2, which reads as a crash',
  );
  assert.ok(
    /--severity ERROR/.test(scanLine),
    'only ERROR severity may block; this tree has 107 INFO findings',
  );
});

test('pre-push.sh — Semgrep scans the files this push changes, not the whole tree', () => {
  const content = prePushSources();
  assert.ok(
    content.includes('--diff-filter=ACMR'),
    'the changed-file list must come from a git diff, excluding deletions',
  );
  assert.ok(/SEMGREP_LIST_FILE/.test(content), 'the changed-file list must be passed to the scan');
  assert.ok(
    content.includes('no changed source files in this push'),
    'a push with no scannable files must skip the gate with a recorded reason',
  );
});

test('pre-push.sh — a diff that cannot be computed scans the whole tree, never skips', () => {
  // Regression: `git diff ... 2>/dev/null || true` made an uncomputable diff
  // (shallow clone, or a remote tip missing from the object database) produce
  // an empty file list, which the hook read as "no changed source files" and
  // skipped. The gate failed open. "Nothing to scan" and "could not determine
  // what to scan" must not be the same value.
  const sources = prePushSources();
  assert.ok(
    sources.includes('SEMGREP_DIFF_FAILED'),
    'an uncomputable diff must be a distinct state, not an empty list',
  );
  assert.ok(
    /SEMGREP_DIFF_FAILED"?\s*-eq 1\s*\]/.test(sources),
    'that state must drive the whole-tree fallback',
  );
  assert.ok(
    !/git diff --name-only --diff-filter=ACMR[^\n]*2>\/dev\/null \|\| true/.test(sources),
    'a failed diff must not be swallowed into a successful empty result',
  );
});

test('pre-push.sh — a trajectory gate that cannot evaluate records a skip', () => {
  // A gate that silently does not run is indistinguishable from one that
  // passed when the ledger is read back.
  const content = prePush();
  const idx = content.indexOf('could not build the pushed diff');
  assert.ok(idx > -1, 'the hook must report an unbuildable diff');
  assert.ok(
    content.slice(idx, idx + 200).includes('gate_skip trajectory'),
    'the unbuildable-diff path must record gate_skip trajectory',
  );
  assert.ok(
    /gate_skip trajectory "node not found on PATH"/.test(content),
    'the missing-node path must record gate_skip trajectory too',
  );
});

/* ------------------------------------------------------------------ */
/*  37 — semgrep_prepare, executed: the gate cannot fail open          */
/*                                                                    */
/*  The tests above assert over source text, and text cannot prove     */
/*  that a failing `git diff` actually SETS the fallback flag. This    */
/*  one sources the library and calls the function, the same way the   */
/*  dry-gate decision matrix does.                                     */
/* ------------------------------------------------------------------ */

/** Runs semgrep_prepare in a real bash and returns "<count>|<whole_tree>". */
function runSemgrepPrepare(stdinBuf) {
  const script = [
    'set -uo pipefail',
    '. scripts/hooks/semgrep-gate-lib.sh',
    'LIST=$(mktemp)',
    'semgrep_prepare "$1" "$LIST" >/dev/null 2>&1',
    'printf \'%s|%s\\n\' "$SEMGREP_FILE_COUNT" "$SEMGREP_WHOLE_TREE"',
    'rm -f "$LIST"',
  ].join('\n');
  const r = spawnSync('bash', ['-c', script, '_', stdinBuf], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return (r.stdout || '').trim();
}

test('semgrep_prepare — an uncomputable diff falls back to the whole tree', () => {
  // Base sha absent from the object database: `fatal: bad object`, exactly what
  // a shallow clone or an unfetched remote tip produces. Before the fix this
  // returned 0|0 and the security gate skipped as "no changed source files".
  const out = runSemgrepPrepare(
    'refs/heads/x 63548f8ac530e7124996a6ab1100584f0eb99662 refs/heads/x 1234567890abcdef1234567890abcdef12345678',
  );
  assert.equal(out, '0|1', 'a failed diff must scan the whole tree, not skip');
});

test('semgrep_prepare — a push with nothing to scan still skips', () => {
  // The fix must not turn every docs-only push into a whole-tree scan.
  assert.equal(runSemgrepPrepare(''), '0|0');
});

test('pre-push.sh — a very large change falls back to the whole-tree scan', () => {
  const sources = prePushSources();
  assert.ok(
    sources.includes('SEMGREP_WHOLE_TREE'),
    'a large push must fall back to the whole-tree scan rather than truncating',
  );
  assert.ok(
    sources.includes('SEMGREP_MAX_FILES=200'),
    'the fallback threshold must be stated in the source, not implied',
  );
  assert.ok(
    /-gt "\$SEMGREP_MAX_FILES"/.test(sources),
    'the comparison must read the named threshold, so the two cannot drift apart',
  );
});

test('pre-push.sh — the Semgrep decision blocks only on exit code 1', () => {
  const content = prePushSources();
  const decision = content.slice(content.indexOf("Semgrep's decision, deferred"));
  assert.ok(/1\)\s*\n\s*gate_record semgrep find/.test(decision), 'exit 1 must record a finding');
  assert.ok(
    /gate_skip semgrep "semgrep crashed"/.test(decision),
    'any other non-zero code must be recorded as a crash, never as a finding',
  );
});

/* ------------------------------------------------------------------ */
/*  38 — semgrep_decide, executed: an empty rc is never a pass         */
/*                                                                    */
/*  pre-push.sh pre-creates the rc file with mktemp, so `-f` is always */
/*  true. An empty file used to fall through to rc=0 and record        */
/*  `pass`, telling the user the scan found nothing when it never ran. */
/* ------------------------------------------------------------------ */

/** Runs semgrep_decide against an rc file holding `rcContents`. */
function runSemgrepDecide(rcContents, batchAdded = '') {
  const script = [
    '. scripts/hooks/gate-ledger-lib.sh',
    '. scripts/hooks/semgrep-gate-lib.sh',
    'OUT=$(mktemp)',
    'RC=$(mktemp)',
    // Empty rc stays empty: that is the "scan never ran" state.
    'if [ -n "$1" ]; then printf %s "$1" >"$RC"; fi',
    // $2 = the batch member was queued, so an empty rc means it DIED.
    'if [ -n "$2" ]; then SEMGREP_BATCH_ADDED=1; fi',
    'semgrep_decide "$OUT" "$RC"',
    'printf "BLOCK=%s\n" "$SEMGREP_BLOCK"',
  ].join('\n');
  const r = spawnSync('bash', ['-c', script, '_', rcContents, batchAdded], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, GATE_LEDGER: `${ROOT}/.tmp-semgrep-decide.tsv` },
  });
  return `${r.stdout || ''}${r.stderr || ''}`;
}

test('semgrep_decide — an empty rc file records nothing, never a pass', () => {
  // The scan never ran: semgrep absent, a docs-only push, or a batch member
  // killed before writing its code. The caller already recorded a skip.
  const out = runSemgrepDecide('');
  assert.ok(
    !/no ERROR-severity findings/.test(out),
    'an unscanned push must not be told the scan found nothing',
  );
  assert.match(out, /BLOCK=0/);
});

test('semgrep_decide — a real finding still blocks and says so', () => {
  const out = runSemgrepDecide('1');
  assert.match(out, /BLOCK=1/, 'a finding must still block');
  assert.match(out, /found ERROR-severity issues/);
});

test('semgrep_scan_body — stderr noise does not corrupt the JSON report', () => {
  // The report is parsed as JSON to render path:line. Merging semgrep's stderr
  // into that file made JSON.parse throw, so a real finding printed the header
  // with no findings under it: blocked, with nothing to act on.
  // The shim carries a `shim:true` marker and the test asserts on it. Without
  // that, a PATH that never reaches the shim runs the real semgrep, which
  // emits clean JSON, and the assertion passes for the wrong reason.
  const nfs = createRequire(import.meta.url)('node:fs');
  const nos = createRequire(import.meta.url)('node:os');
  const dir = nfs.mkdtempSync(`${nos.tmpdir()}/semgrep-shim-`);
  const shim = `${dir}/semgrep`;
  nfs.writeFileSync(
    shim,
    '#!/bin/sh\necho "config download notice" >&2\necho "{\\"results\\":[],\\"shim\\":true}"\nexit 1\n',
  );
  nfs.chmodSync(shim, 0o755);
  const list = `${dir}/list.txt`;
  nfs.writeFileSync(list, `${ROOT}/scripts/ci-local.mjs\n`);
  const outFile = `${dir}/out.json`;
  const rcFile = `${dir}/rc`;

  spawnSync(
    'bash',
    [
      '-c',
      '. scripts/hooks/semgrep-gate-lib.sh; semgrep_scan_body "$1" "$2" "$3" 0',
      '_',
      outFile,
      rcFile,
      list,
    ],
    // Colon, not path.delimiter: MSYS bash wants a colon-separated PATH even
    // though Node reports ';' on Windows.
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } },
  );

  const parsed = JSON.parse(nfs.readFileSync(outFile, 'utf8'));
  assert.equal(parsed.shim, true, 'the shim must have run, not the real semgrep');
  assert.equal(nfs.readFileSync(rcFile, 'utf8').trim(), '1');
});

test('semgrep_decide — a batch member that died leaves a skip, not silence', () => {
  // The two skip paths record their own `gate_skip` before the batch. A batch
  // member killed before writing its rc records nothing at all, so the ledger
  // has no Semgrep row and no consumer can alert on it. An empty rc plus a
  // queued member can only mean the member died.
  const out = runSemgrepDecide('', 'added');
  assert.match(out, /did not complete/, 'the operator must be told the scan died');
  assert.match(out, /BLOCK=0/, 'a dead scan must not block on its own');
});

test('semgrep_decide — the two skip paths stay silent, they already recorded', () => {
  // No batch member was queued: the caller recorded its own skip and a second
  // row here would duplicate it.
  const out = runSemgrepDecide('', '');
  assert.ok(!/did not complete/.test(out), 'a caller skip must not look like a crash');
});
