#!/usr/bin/env node
/**
 * Trajectory gate — ADVISORY first deployment.
 *
 * Wires the deterministic trajectory rules into the commit flow. It is
 * advisory by design: it reports, it does not block. The reason is measured,
 * not stylistic — this repo already learned that a gate switched to blocking
 * before anyone has seen its real violation rate is a gate the team learns to
 * bypass, and that a silent gate never lowers its own count.
 *
 * Flip to blocking with `--enforce` once the advisory run has shown the rate is
 * low and the findings are real.
 *
 * Two rules run here:
 *   suppression_added     — on the staged diff (differential: only what this
 *                           commit ADDS, so existing suppressions stay quiet)
 *   evidence_before_claim — on the session that produced this commit, read from
 *                           `PI_SESSION_FILE`. A human committing from a plain
 *                           terminal has no session: the rule skips with a
 *                           warning rather than failing.
 *
 * Usage:
 *   node scripts/check-trajectory.mjs              # staged diff + this session
 *   node scripts/check-trajectory.mjs --enforce    # exit 1 on findings
 *   node scripts/check-trajectory.mjs --diff <f>   # read a diff from a file
 *   node scripts/check-trajectory.mjs --session <f># read a session from a file
 *
 * Exit code: 0 always, unless `--enforce` is given and findings exist.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { findUnjustifiedSuppressions, findUnverifiedClaims } from './trajectory-rules.mjs';

/**
 * Ceiling for the session file the gate will load.
 *
 * The gate reads the whole session with readFileSync on every commit, because
 * evidence must outlive the tail window that limits which claims are judged.
 * Real sessions in this repo top out at 6.8 MB and parsing one costs ~15 ms, so
 * this is not a speed limit: it is a guard against a runaway file hanging a
 * commit while a heuristic loads a gigabyte into memory. Past the ceiling the
 * evidence rule degrades with a message, the same way a missing session does.
 *
 * Override with TRAJECTORY_MAX_SESSION_BYTES.
 */
export const MAX_SESSION_BYTES = 64 * 1024 * 1024;

function readIfPossible(path, env = process.env) {
  if (path === undefined || path === '') return undefined;
  const ceiling = Number.parseInt(env.TRAJECTORY_MAX_SESSION_BYTES ?? '', 10);
  const limit = Number.isFinite(ceiling) && ceiling > 0 ? ceiling : MAX_SESSION_BYTES;
  try {
    const { size } = statSync(path);
    if (size > limit) {
      console.error(
        `trajectory: session file is too large (${(size / 1024 / 1024).toFixed(1)} MB, ceiling ${(limit / 1024 / 1024).toFixed(0)} MB) — evidence rule skipped, the commit is not blocked.`,
      );
      return undefined;
    }
    return readFileSync(path, 'utf8');
  } catch (err) {
    // A missing session file is the expected case (human committing from a
    // plain terminal) and stays silent. Anything else — EACCES, EISDIR, a
    // mistyped path — is a configuration error, and conflating it with "no
    // session" would hide it behind a clean-looking pass.
    if (err?.code !== 'ENOENT') {
      console.error(
        `trajectory: cannot read session file ${path} (${err?.code ?? err}) — skipping the session rule.`,
      );
    }
    return undefined;
  }
}

/**
 * The staged diff, plus whether git could actually produce it.
 *
 * `git diff --cached` exits 0 when nothing is staged, so an empty string is a
 * legitimate result. A non-zero exit means git failed (no repository, broken
 * index) and the rule never ran — that must not look like a clean pass. This
 * repo has twice shipped a gate that silently measured nothing; warn instead.
 */
function stagedDiff() {
  try {
    return execFileSync('git', ['diff', '--cached', '-U0'], { encoding: 'utf8' });
  } catch (err) {
    console.error(
      `trajectory: git diff --cached failed (${err?.status ?? '?'}) — suppression_added NOT evaluated.`,
    );
    return '';
  }
}

function parseArgs(argv) {
  const options = { enforce: false, diffPath: undefined, sessionPath: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--enforce') options.enforce = true;
    else if (arg === '--diff') options.diffPath = argv[++i];
    else if (arg === '--session') options.sessionPath = argv[++i];
  }
  return options;
}

function formatFinding(finding) {
  const where = finding.path === undefined ? 'session' : `${finding.path}:${finding.line}`;
  return `  ${where}  [${finding.rule}/${finding.code}]  ${finding.message}`;
}

/** How many recent session messages the blocking check looks at. */
export const TAIL_MESSAGES = 20;

export function run(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgs(argv);

  const diff =
    options.diffPath === undefined ? stagedDiff() : (readIfPossible(options.diffPath) ?? '');
  const suppressions = findUnjustifiedSuppressions(diff);

  const sessionPath = options.sessionPath ?? env.PI_SESSION_FILE;
  const sessionText = readIfPossible(sessionPath, env);
  // Blocking judges only the messages proximate to this commit. Without the
  // window one unverified claim would reject every commit for the rest of the
  // session — a gate that cannot be satisfied gets bypassed.
  const claims =
    sessionText === undefined
      ? []
      : findUnverifiedClaims(sessionText, { tailMessages: TAIL_MESSAGES });

  const findings = [...suppressions, ...claims];

  if (sessionText === undefined) {
    console.error(
      'trajectory: no session file (PI_SESSION_FILE unset) — evidence_before_claim skipped. ' +
        'This is expected for a human committing from a plain terminal.',
    );
  }

  if (findings.length === 0) return 0;

  console.error(
    options.enforce ? '\ntrajectory findings (BLOCKING):' : '\ntrajectory findings (advisory):',
  );
  for (const finding of findings) console.error(formatFinding(finding));
  console.error(
    options.enforce
      ? `\n${findings.length} finding(s). The commit is BLOCKED. Fix them, or record why the finding is wrong and re-run.`
      : `\n${findings.length} finding(s). Not blocking — this gate is advisory until its violation rate is measured.`,
  );

  return options.enforce ? 1 : 0;
}

if (process.argv[1]?.endsWith('check-trajectory.mjs')) {
  process.exit(run());
}
