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
 * Parse a byte size written the way a human writes it: `67108864`, `64MB`,
 * `64m`, `1 GB`. Returns undefined when the value is not a positive size.
 *
 * A plain `Number.parseInt` would read `64MB` as 64 bytes, which silently
 * disables the ceiling — and with it the evidence rule — for anyone who wrote
 * a human-readable limit.
 */
function parseByteSize(raw) {
  if (typeof raw !== 'string') return undefined;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|k|mb|m|gb|g)?\s*$/i.exec(raw);
  if (match === null) return undefined;
  const value = Number.parseFloat(match[1]);
  const unit = (match[2] ?? 'b').toLowerCase();
  const factor = {
    b: 1,
    k: 1024,
    kb: 1024,
    m: 1024 ** 2,
    mb: 1024 ** 2,
    g: 1024 ** 3,
    gb: 1024 ** 3,
  };
  const bytes = Math.floor(value * (factor[unit] ?? 1));
  return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
}

/** 64 MB default. Override with `TRAJECTORY_MAX_SESSION_BYTES` (bytes or a suffix like `64MB`). */
export const MAX_SESSION_BYTES = 64 * 1024 * 1024;

/** Why the session rule was skipped, so the caller does not also claim "no session". */
let skipReason;

/**
 * Read a file, refusing anything above the size ceiling.
 *
 * `label` only shapes the message: the session drives `skipReason`, because the
 * diff path reuses this helper and must not overwrite why the evidence rule did
 * not run.
 */
function readIfPossible(path, env = process.env, label = 'session') {
  if (path === undefined || path === '') return undefined;
  const limit = parseByteSize(env.TRAJECTORY_MAX_SESSION_BYTES) ?? MAX_SESSION_BYTES;
  const note = (reason) => {
    if (label === 'session') skipReason = reason;
    console.error(`trajectory: ${reason}`);
  };
  try {
    const { size } = statSync(path);
    if (size > limit) {
      note(
        `${label} file is too large (${(size / 1024 / 1024).toFixed(1)} MB, ceiling ${(limit / 1024 / 1024).toFixed(0)} MB) — skipped, the commit is not blocked.`,
      );
      return undefined;
    }
    return readFileSync(path, 'utf8');
  } catch (err) {
    // A missing SESSION file is the expected case (human committing from a plain
    // terminal) and stays silent. Anything else — EACCES, EISDIR, a mistyped
    // path — is a configuration error, and conflating it with "no session"
    // would hide it behind a clean-looking pass. For a DIFF, ENOENT is never
    // expected: `--diff` is how CI and pre-push feed the gate, so a missing file
    // there means the rule would measure nothing while looking green.
    if (err?.code !== 'ENOENT' || label === 'diff') {
      note(`cannot read ${label} file ${path} (${err?.code ?? err}) — skipping the rule.`);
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
    if (arg === '--enforce') {
      options.enforce = true;
    } else if (arg === '--diff' || arg === '--session') {
      const value = argv[++i];
      // A flag at the end of the line, or followed by another flag, used to
      // yield `undefined`; an empty string slipped past both. Either way an
      // empty diff then passed the suppression rule in silence. Measured
      // nothing while looking green is the worst outcome for a gate, so a
      // missing value is an error, not a default.
      if (value === undefined || value === '' || value.startsWith('--')) {
        throw new Error(`trajectory: ${arg} needs a value`);
      }
      if (arg === '--diff') options.diffPath = value;
      else options.sessionPath = value;
    }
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
  // Reset per invocation: `run` is called repeatedly by the test suite in one
  // process, and a stale reason would suppress the "no session" message that a
  // later call legitimately needs to print.
  skipReason = undefined;
  const options = parseArgs(argv);

  const diff =
    options.diffPath === undefined
      ? stagedDiff()
      : (readIfPossible(options.diffPath, env, 'diff') ?? '');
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

  if (sessionText === undefined && skipReason === undefined) {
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
  try {
    process.exit(run());
  } catch (err) {
    // A malformed invocation must fail loudly: silently measuring nothing is
    // worse than not running at all.
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
