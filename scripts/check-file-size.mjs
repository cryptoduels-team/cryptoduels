#!/usr/bin/env node
/**
 * F3-G7 — File size gate.
 *
 * Runs as a pre-push hook AND as a manual / CI command. Differential mode:
 * BLOCKS the push only when the current push moves a file ACROSS the
 * threshold — files already over the limit in the remote ref stay silent.
 *
 * Thresholds:
 *   - Code files: 400 LoC (clean-code skill, line 203)
 *   - Skill documents (SKILL.md under .pi/skills/): 500 LoC
 *     (learn skill line 108, G3 quality gate line 248, skill-creator lines 93/99)
 *   - Pipeline/meta skills: exempt (no strict limit)
 *
 * Exemptions (director-confirmed 2026-05-28, AGENTS.md F3-G7):
 *   - test files (`.test.*`, `.spec.*`) — fixtures + variation budget
 *   - `contracts/scripts/` — E2E engineering scripts
 *   - ephemeral / generated paths (`.stryker-tmp/`, `generated/`, etc.)
 *   - plain documentation (.md/.mdx outside .pi/skills/) — prose is not LoC-gated
 *
 * Exit code: 0 when no file crosses the threshold; 1 when one or more do.
 */

import { pathToFileURL } from 'node:url';
import {
  batchLocAtSha,
  defaultRemoteHead,
  filesChangedBetween,
  filesInRef,
  formattingInvariantOutgrowth,
  locAtSha,
  locInWorkingTree,
  refExists,
  textAtSha,
  textInWorkingTree,
  tokenize,
} from './file-size-baseline.mjs';
import { PIPELINE_SKILLS } from './skills/validate-skills.mjs';

/** AGENTS.md convention — code files. Change here if the project policy moves. */
export const MAX_LOC = 400;

/** Skill document threshold (learn/skill-creator conventions). */
export const SKILL_DOC_MAX_LOC = 500;

/**
 * Pipeline / meta skills — exempt from the SKILL_DOC_MAX_LOC limit.
 * Canonical source: validate-skills.mjs PIPELINE_SKILLS (single source of truth).
 */
export const META_SKILLS = Object.freeze([...PIPELINE_SKILLS]);

/**
 * Filename / path patterns that are exempt from the gate. Ordered for the
 * common case first (tests > generated > engineering scripts).
 *
 * Thresholds summary:
 *   - code files (.ts, .tsx, .mjs, .sol, …)          → 400 LoC
 *   - SKILL.md under .pi/skills/<name>/              → 500 LoC (meta: exempt)
 *   - plain .md/.mdx outside .pi/skills/             → excluded (prose)
 *   - test/spec/engineering/generated files           → excluded
 */
export const EXCLUDED_PATTERNS = Object.freeze([
  // Plain documentation (.md/.mdx): prose is not LoC-gated.  SKILL.md
  // under .pi/skills/ is handled separately via isSkillDoc() + getThreshold()
  // and is explicitly NOT excluded in isExcluded() below.
  /\.mdx?$/,
  // Test files — fixtures + permutations legitimately push LoC.
  /\.test\.(mjs|cjs|js|jsx|ts|tsx)$/,
  /\.spec\.(mjs|cjs|js|jsx|ts|tsx)$/,
  // contracts/scripts/ holds standalone Hardhat scripts that are not shipped
  // to the frontend or worker; they're allowed to grow.
  /^contracts\/scripts\//,
  // Repo-root scripts/ is the same case, and both GGA-rules.md and the
  // clean-code skill list `scripts/` next to `contracts/scripts/` in the
  // "NOT gated" clause. The pattern was missing, so the gate capped them
  // anyway -- found when this very file crossed 400 while making the gate
  // honest. One-off operational scripts lose readability when split; they
  // are not shipped code paths, which is what the cap protects.
  /^scripts\//,
  // Vendored third-party source: copied verbatim on purpose, because its value
  // is being identical to what runs on chain. contracts/contracts/vendor/VRF.sol
  // is the ECVRF verifier Ronin's coordinator ships (Chainlink, MIT); splitting
  // it to fit a cap would destroy the only reason it exists. Same exclusion the
  // token-budget and Solhint gates already carry.
  /(^|\/)vendor\//,
  // Test infrastructure: the 400-line cap protects shipped code paths, and
  // both GGA-rules.md and the clean-code skill exempt these by name. Without
  // this pattern the rule was prose only -- the gate still capped them.
  /(^|\/)test-support\//,
  /^apps\/worker\/tests\//,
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

/** Decide whether the file path is a skill document under .pi/skills/. */
export function isSkillDoc(filePath) {
  const p = filePath.replace(/\\/g, '/');
  return /^\.pi\/skills\/([^/]+)\/SKILL\.mdx?$/.test(p);
}

/** Extract the skill directory name from a skill document path. */
export function skillDirName(filePath) {
  const p = filePath.replace(/\\/g, '/');
  const m = p.match(/^\.pi\/skills\/([^/]+)\/SKILL\.mdx?$/);
  return m ? m[1] : null;
}

/** Decide whether the file path falls outside the gate scope. */
export function isExcluded(filePath) {
  const p = filePath.replace(/\\/g, '/');
  if (isSkillDoc(p)) return false;
  for (const re of EXCLUDED_PATTERNS) {
    if (re.test(p)) return true;
  }
  return false;
}

/**
 * Return the line-count limit for a given file path.
 *   - Meta/pipeline skill SKILL.md → Infinity (exempt)
 *   - Knowledge skill SKILL.md → SKILL_DOC_MAX_LOC (500)
 *   - All other source files → MAX_LOC (400)
 */
export function getThreshold(filePath) {
  if (isSkillDoc(filePath)) {
    const dir = skillDirName(filePath);
    if (dir && PIPELINE_SKILLS.has(dir)) return Infinity;
    return SKILL_DOC_MAX_LOC;
  }
  return MAX_LOC;
}

/**
 * Decide the status of a single file against the threshold.
 * Pure function — no I/O. The caller resolves currentLoc + baselineLoc.
 *
 * Status taxonomy:
 *   - `excluded`               → exemption pattern matched
 *   - `ok`                     → at or below threshold (or shrinking past it)
 *   - `crossed-threshold`      → went from ≤ threshold to > threshold in this push
 *   - `over-but-not-crossed`   → was already > threshold in the baseline → silent
 */
export function evaluateFile({ filePath, currentLoc, baselineLoc }) {
  if (isExcluded(filePath)) {
    return { status: 'excluded', filePath, currentLoc, baselineLoc };
  }
  const threshold = getThreshold(filePath);
  if (currentLoc <= threshold) {
    return { status: 'ok', filePath, currentLoc, baselineLoc };
  }
  if (baselineLoc !== null && baselineLoc > threshold) {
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
    if (parts.length !== 4) continue;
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
// CLI / output formatting
// ──────────────────────────────────────────────────────────────────

function formatBlock(results) {
  const crossed = results.filter((r) => r.status === 'crossed-threshold');
  if (crossed.length === 0) return null;
  // Convention reference (Spanish): "Maximo 400 lineas por archivo".
  const lines = [
    '',
    `BLOCKED: F3-G7 file-size gate \u2014 ${crossed.length} file(s) cross their LoC threshold`,
    '       Convention: AGENTS.md code 400 LoC / skill docs 500 LoC.',
    '       Mode: fail-hard \u2014 this push is BLOCKED. Split or refactor the file(s) above.',
    '',
  ];
  for (const r of crossed) {
    const threshold = getThreshold(r.filePath);
    const limit = threshold === Infinity ? '\u221E' : threshold;
    const delta =
      r.baselineLoc === null ? '(new file)' : `(was ${r.baselineLoc} \u2192 now ${r.currentLoc})`;
    lines.push(`  - ${r.filePath}: ${r.currentLoc} LoC (limit ${limit}) ${delta}`);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Hook mode — parse the pre-push protocol from stdin and accumulate
 * per-ref evaluations. Returns the flat result list.
 */
/**
 * Report refs whose line counts could not be read. Silence here means the gate
 * exits 0 having measured nothing, which is indistinguishable from "all good".
 */
export function formatUnmeasured(unmeasured) {
  if (!unmeasured || unmeasured.length === 0) return null;
  const lines = [
    '',
    'WARNING: F3-G7 file-size gate could not measure every file in this push',
    '       These refs exist but their blob sizes were unreadable. Files behind',
    '       them were NOT checked — this is not a pass.',
    '',
  ];
  for (const u of unmeasured) {
    const short = u.sha.slice(0, 7);
    lines.push(`  - ${u.ref} (${short}): ${u.count} file(s) unmeasured — ${u.reason}`);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Report pre-existing violations the ratchet tolerates.
 *
 * The gate is differential on purpose: it blocks files that CROSS the limit in
 * this push, not the ones that were already over it. Silence is what makes that
 * policy rot — a file at 405 lines is invisible forever, and nobody learns it
 * exists until they touch it. A warning keeps the policy and removes the blind
 * spot.
 */
export function formatTolerated(results) {
  const tolerated = results.filter((r) => r.status === 'over-but-not-crossed');
  if (tolerated.length === 0) return null;
  const lines = [
    '',
    `NOTE: F3-G7 file-size gate — ${tolerated.length} file(s) were already over their limit`,

    '       These are NOT blocking: the gate is differential and only fails on a',
    '       push that moves a file across its threshold. Split them when you touch',
    '       them; that is the only moment the ratchet lets you shrink the count.',
    '',
  ];
  for (const r of tolerated) {
    const threshold = getThreshold(r.filePath);
    const limit = threshold === Infinity ? '∞' : threshold;
    lines.push(`  - ${r.filePath}: ${r.currentLoc} LoC (limit ${limit})`);
  }
  lines.push('');
  return lines.join('\n');
}

function evaluatePrePush(stdin) {
  const refs = parsePrePushStdin(stdin);
  const results = [];
  const unmeasured = [];
  for (const ref of refs) {
    if (ref.isDelete) continue;
    let changed;
    if (ref.isNewBranch) {
      changed = filesInRef(ref.localSha).filter((p) =>
        /^(apps|packages|contracts|scripts)\//.test(p),
      );
    } else {
      // A remote sha that does not resolve locally (pruned ref, shallow clone,
      // fork workflow) makes `git diff` exit 128, which the helper turns into an
      // empty list -- indistinguishable from "nothing changed". Report it instead
      // of skipping the ref: a gate that measured nothing must not look green.
      if (!refExists(ref.remoteSha)) {
        unmeasured.push({
          ref: ref.localRef,
          sha: ref.remoteSha,
          count: 0,
          reason: 'the remote ref does not resolve locally, so the diff could not be computed',
        });
        continue;
      }
      changed = filesChangedBetween(ref.remoteSha, ref.localSha);
    }
    if (changed.length === 0) continue;
    const currentMeasure = batchLocAtSha(ref.localSha, changed);
    // The push tip could not be read. That is never legitimate: the commit
    // exists, we are pushing it. Saying nothing would report success for files
    // that were never measured.
    if (currentMeasure.measurementFailed) {
      unmeasured.push({
        ref: ref.localRef,
        sha: ref.localSha,
        count: changed.length,
        reason: currentMeasure.failureReason,
      });
    }
    const baselineSha = ref.isNewBranch ? defaultRemoteHead() : ref.remoteSha;
    const baselineMeasure = batchLocAtSha(baselineSha, changed);
    // A null baseline is only legitimate when the baseline ref does not exist
    // yet (a brand-new branch with no origin/main to compare against). When the
    // ref does exist, a failed read hides every file behind "no baseline".
    if (baselineMeasure.measurementFailed && refExists(baselineSha)) {
      unmeasured.push({
        ref: ref.localRef,
        sha: baselineSha,
        count: changed.length,
        reason: baselineMeasure.failureReason,
      });
    }
    for (const path of changed) {
      const currentLoc = currentMeasure.locs.get(path);
      // Both mean unmeasured, for different reasons: `null` is "not present at
      // that sha"; `undefined` is "the parser never reached this path" (a desynced
      // or truncated stream). Reading `undefined` as a number made every file look
      // like it had crossed the threshold.
      if (currentLoc === null || currentLoc === undefined) continue;
      const baselineLoc = baselineMeasure.locs.get(path) ?? null;
      const result = evaluateFile({ filePath: path, currentLoc, baselineLoc });
      // Both token texts MUST come from git: the pushed commit decides, not a
      // working tree that may be dirty (a local revert would whitewash a real
      // crossing in the pushed bytes).
      const carved = formattingCarveOut(
        result,
        textAtSha(baselineSha, path),
        textAtSha(ref.localSha, path),
      );
      if (carved.formattingOnly) continue; // reclassified — do not push the original
      results.push(result);
    }
  }
  return { results, unmeasured };
}

/**
 * Fallback mode — used when invoked without args and without stdin, e.g.
 * `pnpm check:file-size` from the developer's shell.
 */
function evaluateFallback() {
  const base = defaultRemoteHead();
  // Without this guard a clone that has never fetched the base branch measures
  // nothing and exits 0, which reads as "every file is fine".
  if (!refExists(base)) {
    return {
      results: [],
      unmeasured: [
        {
          ref: base,
          sha: base,
          count: 0,
          reason: 'the base ref does not resolve locally (never fetched?), so nothing was measured',
        },
      ],
    };
  }
  const changed = filesChangedBetween(base, 'HEAD');
  // One shape everywhere — main() destructures { results, unmeasured }.
  return {
    results: changed
      .map((path) => {
        const currentLoc = locInWorkingTree(path);
        if (currentLoc === null) return null;
        const baselineLoc = locAtSha(base, path);
        const result = evaluateFile({ filePath: path, currentLoc, baselineLoc });
        // Same carve-out as manual (both sides read the working tree here):
        // without it a formatter expansion would block in the developer's shell
        // while passing pre-push — the inconsistency the carve-out avoids.
        const carved = formattingCarveOut(result, textAtSha(base, path), textInWorkingTree(path));
        return carved.formattingOnly ? carved : result;
      })
      .filter(Boolean),
    unmeasured: [],
  };
}

/**
 * Formatting-invariant carve-out shared by all three modes (forge fmt K&R
 * adoption): a LoC crossing may be token-identical reformatting or the
 * formatter's balanced brace expansion of a single-statement `if` —
 * formatting-only, never a semantic crossing. Returns the reclassified
 * `{...result, status:'ok', formattingOnly:true}` or the original.
 */
function formattingCarveOut(result, baseText, curText) {
  if (
    result.status !== 'crossed-threshold' ||
    baseText === null ||
    curText === null ||
    !formattingInvariantOutgrowth(tokenize(baseText), tokenize(curText))
  ) {
    return result;
  }
  return { ...result, status: 'ok', formattingOnly: true };
}

/** Manual mode — evaluate the given paths against the working tree LoC. */
function evaluateManual(paths) {
  // Manual mode still resolves a baseline when it can (origin/main, the same
  // fallback the ratchet gates use): without it a formatter expansion would
  // read as a new file and the whitespace-only carve-out could never apply.
  let baseSha = null;
  try {
    const remote = defaultRemoteHead();
    if (refExists(remote)) baseSha = remote;
  } catch {
    // no git / fresh clone → new-file semantics, as before
  }
  const results = paths
    .map((path) => {
      const currentLoc = locInWorkingTree(path);
      if (currentLoc === null) return null;
      const baselineLoc = baseSha ? locAtSha(baseSha, path) : null;
      const result = evaluateFile({ filePath: path, currentLoc, baselineLoc });
      // Manual-mode semantics: BOTH sides read the working tree (the file on
      // disk IS the commit under review here).
      const carved = formattingCarveOut(
        result,
        baseSha ? textAtSha(baseSha, path) : null,
        textInWorkingTree(path),
      );
      return carved.formattingOnly ? carved : result;
    })
    .filter(Boolean);
  return { results, unmeasured: [] };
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
      if (data.trim().length === 0) process.exit(0);
      results = evaluatePrePush(data);
    } else {
      results = evaluateFallback();
    }
  }
  // All three modes return { results, unmeasured }: one shape, no guessing.
  const { results: evaluated, unmeasured } = results;
  const block = formatBlock(evaluated);
  if (block !== null) {
    process.stderr.write(block);
    process.exit(1);
  }
  const warning = formatUnmeasured(unmeasured);
  if (warning !== null) process.stderr.write(warning);
  const tolerated = formatTolerated(evaluated);
  if (tolerated !== null) process.stderr.write(tolerated);
  process.exit(0);
}

// Run only when invoked directly, not when imported by the test file.
const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  main().catch((err) => {
    process.stderr.write(`check-file-size: internal error \u2014 ${err?.message ?? err}\n`);
    process.exit(1);
  });
}
