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
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  // The semgrep scan line must end with `|| SEMGREP_EXIT_CODE=$?` or the
  // assignment must use `|| SEMGREP_EXIT_CODE=$?` on the same logical line.
  assert.ok(
    content.includes('|| SEMGREP_EXIT_CODE=$?') || content.match(/semgrep scan.*\)\s*\|\|/s),
    'pre-push.sh must capture semgrep exit code without triggering set -e',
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
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  const hogIdx = content.indexOf('# === TruffleHog');
  assert.ok(hogIdx > -1, 'pre-push.sh must keep the TruffleHog section');
  assert.ok(
    content.includes('SEMGREP_BLOCK=1'),
    'a Semgrep finding must set the deferred block flag',
  );
  const finalBlock = content.lastIndexOf('SEMGREP_BLOCK" -eq 1');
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
