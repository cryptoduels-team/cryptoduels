#!/usr/bin/env node
/**
 * F3-G7 — File size gate (CLAUDE.md "Maximo 400 lineas por archivo").
 *
 * Runs as a pre-push hook AND as a manual / CI command. Differential mode:
 * BLOCKS the push only when the current push moves a file ACROSS the
 * 400 LoC threshold (≤ 400 → > 400) — files already over the limit in the
 * remote ref stay silent. This avoids re-blocking every PR that touches
 * pre-existing violators.
 *
 * Exemptions (director-confirmed 2026-05-28, AGENTS.md F3-G7):
 *   - test files (`.test.*`, `.spec.*`) — fixtures + variation budget
 *   - `contracts/scripts/` — E2E engineering scripts
 *   - ephemeral / generated paths (`.stryker-tmp/`, `generated/`, etc.)
 *
 * The two original violators (`bot.ts` 454→359 LoC,
 * `HigherLowerAnimation.tsx` 439→277 LoC) are already split.
 * Pre-existing files over 400 LoC (e.g. `message.ts` 421, `CryptoDuelsVault.sol`
 * 494) remain silent by design — differential mode compares against the remote
 * default head so they land as `over-but-not-crossed`.
 *
 * Modes (selected at runtime, in order of precedence):
 *
 *   1. CLI args present  → manual mode: evaluate the given paths against the
 *                          file-system LoC, no baseline lookup.
 *   2. stdin non-empty   → pre-push hook mode: parse git's pre-push protocol
 *                          (`<local-ref> <local-sha> <remote-ref> <remote-sha>`
 *                          per ref, one per line) and evaluate every file
 *                          changed between remote-sha and local-sha,
 *                          looking up baseline LoC at remote-sha.
 *   3. stdin empty       → fallback: diff vs `origin/<default-branch>` and
 *                          evaluate the working-tree LoC for each changed file.
 *
 * Exit code: 0 when no file crosses the threshold; 1 when one or more do.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** CLAUDE.md convention. Change here if the project policy moves. */
export const MAX_LOC = 400;

/**
 * Filename / path patterns that are exempt from the gate. Ordered for the
 * common case first (tests > generated > engineering scripts).
 */
export const EXCLUDED_PATTERNS = Object.freeze([
  // Documentation — the convention is "Maximo 400 lineas por archivo" for code, and
  // this repo's skill documents are deliberately long (59 SKILL.md files are over
  // 400 LoC on the default head, e.g. commit-reveal-games at 813). Counting prose
  // as LoC blocked a merge whose only sin was importing files already on main.
  /\.(md|mdx)$/,
  // Test files — fixtures + permutations legitimately push LoC.
  /\.test\.(mjs|cjs|js|jsx|ts|tsx)$/,
  /\.spec\.(mjs|cjs|js|jsx|ts|tsx)$/,
  // contracts/scripts/ holds standalone Hardhat scripts (e2e-deposit-test,
  // e2e-vrf-fix-verify, etc.) that are not shipped to the frontend or
  // worker; they're allowed to grow.
  /^contracts\/scripts\//,
  // Ephemeral / generated — should be gitignored already, but defence in
  // depth in case a stray commit slips through.
  /(^|\/)\.stryker-tmp\//,
  /(^|\/)generated\//,
  /(^|\/)dist\//,
  /(^|\/)\.next\//,
  /(^|\/)\.turbo\//,
  /(^|\/)coverage\//,
  /(^|\/)typechain(-types)?\//,
  /(^|\/)artifacts\//,
  /(^|\/)cache\//,
  // hardhat-deploy emits the JSON deployment artifacts here on every
  // network deploy — bytecode + abi + linkReferences blow past 400 LoC by
  // design and are not source code.
  /(^|\/)deployments\//,
]);

const ZERO_SHA = '0000000000000000000000000000000000000000';

/** Decide whether the file path falls outside the gate scope. */
export function isExcluded(filePath) {
  // Normalise to forward slashes so the regex matches on Windows Git Bash.
  const p = filePath.replace(/\\/g, '/');
  for (const re of EXCLUDED_PATTERNS) {
    if (re.test(p)) return true;
  }
  return false;
}

/**
 * Decide the status of a single file against the threshold.
 * Pure function — no I/O. The caller resolves currentLoc + baselineLoc.
 *
 * Status taxonomy:
 *   - `excluded`               → exemption pattern matched
 *   - `ok`                     → at or below threshold (or shrinking past it)
 *   - `crossed-threshold`      → went from ≤ MAX to > MAX in this push
 *   - `over-but-not-crossed`   → was already > MAX in the baseline → silent
 */
export function evaluateFile({ filePath, currentLoc, baselineLoc }) {
  if (isExcluded(filePath)) {
    return { status: 'excluded', filePath, currentLoc, baselineLoc };
  }
  if (currentLoc <= MAX_LOC) {
    return { status: 'ok', filePath, currentLoc, baselineLoc };
  }
  // currentLoc > MAX_LOC. Discriminate by baseline.
  if (baselineLoc !== null && baselineLoc > MAX_LOC) {
    return { status: 'over-but-not-crossed', filePath, currentLoc, baselineLoc };
  }
  return { status: 'crossed-threshold', filePath, currentLoc, baselineLoc };
}

/**
 * Parse the git pre-push stdin protocol.
 *
 * Each line: `<local-ref> <local-sha> <remote-ref> <remote-sha>`
 *
 * `remote-sha === 40 zeros` → new branch (no remote baseline yet).
 * `local-sha === 40 zeros`  → branch deletion (caller should skip).
 */
export function parsePrePushStdin(stdin) {
  if (!stdin || stdin.trim().length === 0) return [];
  const lines = stdin
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const refs = [];
  for (const line of lines) {
    const parts = line.split(/\s+/);
    if (parts.length !== 4) continue; // malformed line — skip silently
    const [localRef, localSha, remoteRef, remoteSha] = parts;
    refs.push({
      localRef,
      localSha,
      remoteRef,
      remoteSha,
      isNewBranch: remoteSha === ZERO_SHA,
      isDelete: localSha === ZERO_SHA,
    });
  }
  return refs;
}

// ──────────────────────────────────────────────────────────────────
// CLI / git plumbing — kept thin so the pure layer above is testable.
// ──────────────────────────────────────────────────────────────────

/**
 * Run a git command and return stdout as a UTF-8 string.
 *
 * git emits status 128 for the well-known "ref / path not found" family of
 * errors (the only non-fatal case the callers here care about). Anything
 * else (corrupt repo, permissions, invalid argv, runtime crash) is a real
 * failure that the hook should surface on stderr so it doesn't mislabel a
 * working-tree file as "new" because git silently choked on it.
 */
function git(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 128) {
      return ''; // expected — path/ref not present at this revision
    }
    process.stderr.write(`check-file-size: git ${args.join(' ')} failed: ${err?.message ?? err}\n`);
    return '';
  }
}

/** Count lines in a string. Matches `wc -l` semantics for trailing newline. */
function countLines(text) {
  if (text === '' || text === undefined) return 0;
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 0x0a) n++;
  // Trailing content without final newline still counts as a line.
  if (text.length > 0 && text.charCodeAt(text.length - 1) !== 0x0a) n++;
  return n;
}

/** LoC of a path at a given commit SHA (null if path didn't exist there). */
function locAtSha(sha, filePath) {
  const out = git(['show', `${sha}:${filePath}`]);
  return out === '' ? null : countLines(out);
}

/** LoC of a path in the working tree (null if missing). */
function locInWorkingTree(filePath) {
  if (!existsSync(filePath)) return null;
  return countLines(readFileSync(filePath, 'utf8'));
}

/** Files changed between two refs, excluding deletes. */
function filesChangedBetween(fromRef, toRef) {
  const out = git(['diff', '--name-only', '--diff-filter=ACMR', `${fromRef}...${toRef}`]);
  return out
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Files in a single commit/ref (used when pushing a brand-new branch). */
function filesInRef(sha) {
  const out = git(['ls-tree', '-r', '--name-only', sha]);
  return out
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function formatBlock(results) {
  const crossed = results.filter((r) => r.status === 'crossed-threshold');
  if (crossed.length === 0) return null;
  const lines = [
    '',
    `BLOCKED: F3-G7 file-size gate — ${crossed.length} file(s) cross the ${MAX_LOC} LoC convention`,
    '       Convention: CLAUDE.md "Maximo 400 lineas por archivo".',
    '       Mode: fail-hard — this push is BLOCKED. Split or refactor the file(s) above.',
    '',
  ];
  for (const r of crossed) {
    const delta =
      r.baselineLoc === null ? '(new file)' : `(was ${r.baselineLoc} → now ${r.currentLoc})`;
    lines.push(`  - ${r.filePath}: ${r.currentLoc} LoC ${delta}`);
  }
  lines.push('');
  return lines.join('\n');
}

function defaultRemoteHead() {
  // Best-effort: prefer the explicit symbolic ref if configured, fall back
  // to origin/main which is the project default.
  const symbolic = git(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']).trim();
  if (symbolic !== '') return symbolic.replace('refs/remotes/', '');
  return 'origin/main';
}

/**
 * Hook mode — parse the pre-push protocol from stdin and accumulate
 * per-ref evaluations. Returns the flat result list.
 */
function evaluatePrePush(stdin) {
  const refs = parsePrePushStdin(stdin);
  const results = [];
  for (const ref of refs) {
    if (ref.isDelete) continue;
    let changed;
    if (ref.isNewBranch) {
      // No remote baseline — every tracked file in localSha is "introduced"
      // by this push. We only evaluate files within the working tree's
      // typical source roots to avoid pathological scans on monorepo roots.
      changed = filesInRef(ref.localSha).filter((p) =>
        /^(apps|packages|contracts|scripts)\//.test(p),
      );
    } else {
      changed = filesChangedBetween(ref.remoteSha, ref.localSha);
    }
    for (const path of changed) {
      const currentLoc = locAtSha(ref.localSha, path);
      if (currentLoc === null) continue; // path doesn't exist at localSha
      const baselineLoc = ref.isNewBranch
        ? locAtSha(defaultRemoteHead(), path)
        : locAtSha(ref.remoteSha, path);
      results.push(evaluateFile({ filePath: path, currentLoc, baselineLoc }));
    }
  }
  return results;
}

/**
 * Fallback mode — used when invoked without args and without stdin, e.g.
 * `pnpm check:file-size` from the developer's shell.
 */
function evaluateFallback() {
  const base = defaultRemoteHead();
  const changed = filesChangedBetween(base, 'HEAD');
  return changed
    .map((path) => {
      const currentLoc = locInWorkingTree(path);
      if (currentLoc === null) return null;
      const baselineLoc = locAtSha(base, path);
      return evaluateFile({ filePath: path, currentLoc, baselineLoc });
    })
    .filter(Boolean);
}

/** Manual mode — evaluate the given paths against the working tree LoC. */
function evaluateManual(paths) {
  return paths
    .map((path) => {
      const currentLoc = locInWorkingTree(path);
      if (currentLoc === null) return null;
      return evaluateFile({ filePath: path, currentLoc, baselineLoc: null });
    })
    .filter(Boolean);
}

/**
 * Read stdin to completion. Returns the data plus a `wasPiped` flag so the
 * caller can distinguish three states:
 *   - TTY (interactive shell)               → manual invocation, OK to fall back.
 *   - piped with data                       → pre-push hook with refs to scan.
 *   - piped but empty                       → pre-push hook with no refs;
 *                                             do NOT fall back to origin/main
 *                                             because the local main may be
 *                                             stale relative to the in-flight
 *                                             push.
 */
async function readStdinAll() {
  if (process.stdin.isTTY) return { data: '', wasPiped: false };
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return { data, wasPiped: true };
}

async function main() {
  const args = process.argv.slice(2);
  let results;
  if (args.length > 0) {
    results = evaluateManual(args);
  } else {
    const { data, wasPiped } = await readStdinAll();
    if (wasPiped) {
      // Piped from the pre-push hook. Empty payload → git supplied no refs
      // (rare but possible); exit silently rather than evaluate against a
      // stale baseline.
      if (data.trim().length === 0) process.exit(0);
      results = evaluatePrePush(data);
    } else {
      results = evaluateFallback();
    }
  }
  const block = formatBlock(results);
  if (block !== null) {
    // Use stderr so the hook output stays distinct from git's own stdout.
    process.stderr.write(block);
    process.exit(1);
  }
  process.exit(0);
}

// Run only when invoked directly, not when imported by the test file.
// `pathToFileURL` normalises the Windows path (handles drive-letter `C:\` vs `C:/` and the
// `file:///` triple-slash for drive letters); guard against `process.argv[1]`
// being undefined when this module is imported via `node -e`.
const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  main().catch((err) => {
    // A hook that crashes on a security gate must fail closed: a bug in
    // this script must never silently pass a push that exceeds the file
    // size limit. Log to stderr and exit non-zero.
    process.stderr.write(`check-file-size: internal error — ${err?.message ?? err}\n`);
    process.exit(1);
  });
}
