#!/usr/bin/env bash
# CryptoDuels pre-push security chain (versioned, installed by simple-git-hooks).
#
# Chain: PATH bootstrap → F3-G7 file-size gate → type-check gate →
#         affected-tests gate → DRY new-clones gate → Semgrep security scan
#         → TruffleHog secret scan.
#
# Affected-tests gate exists because the GitHub Free CI quota (2,000 min/mo,
# exhausted Sep 2026 at 2,236 min) forbids pull_request test triggers.
# Only a local gate can verify tests before merge at zero Actions cost.
# See docs/runbooks/ci-runners.md.
# First-party file. simple-git-hooks writes the wrapper; this is the gate body.
#
# ◾ THIRD-PARTY EXTENSION: do not append to .git/hooks/pre-push (regenerated
#   on install). Point your tool at the RC file instead
#   (`SIMPLE_GIT_HOOKS_RC=".git/hooks/pre-push.rc"`); the wrapper sources it
#   when present.

set -euo pipefail

# === PATH bootstrap (Windows registry fallback) ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"
# shellcheck source=./gate-ledger-lib.sh
. "$(dirname "$0")/gate-ledger-lib.sh"

# Capture git's pre-push stdin once: bash's stdin is consumed by the first
# reader and the file-size gate needs the same protocol that the rest of the
# hook would otherwise eat.
STDIN_BUF=$(cat)

# === F3-G7 file-size gate (fail-hard) ===
# Convention: AGENTS.md "Maximo 400 lineas por archivo".
# Differential mode — blocks only when this push moves a file across the
# 400 LoC threshold; pre-existing violators (e.g. message.ts, CryptoDuelsVault.sol)
# stay silent because baseline is compared against the remote default head.
if ! printf '%s' "$STDIN_BUF" | node scripts/check-file-size.mjs; then
  echo "F3-G7 file-size gate blocked the push. Split files above 400 LoC."
  exit 1
fi

# === Comment-budget gate (fail-hard) ===
# /delete-comment protocol (skill in .pi/skills/delete-comment): a prod
# file may not gain new `//` prose beyond its merge-base baseline.
if ! node scripts/check-comments.mjs; then
  echo "Comment-budget gate blocked the push. Classify with /delete-comment."
  exit 1
fi

# === Trajectory gate (fail-hard) ===
# Also runs at push, not only at commit. pre-commit is the first line, but a
# commit can reach the remote without it (made before the hook existed, in
# another worktree, or by a human who bypassed it). Layer 3 is the only one
# that also covers a human running `git push` directly, which is why the
# file size gate lives here too.
#
# The gate reads a diff, so this builds one from the pushed range: the hook's
# stdin carries `<local ref> <local sha> <remote ref> <remote sha>`. A new
# branch (all-zero remote sha) diffs against origin/main instead.
if command -v node >/dev/null 2>&1; then
  # First ref line only, without a pipe: a push can carry several refs, and
  # `printf | head -n 1` under `set -o pipefail` dies on SIGPIPE. That exact
  # shape once killed a push silently in this repo.
  TRAJ_FIRST=${STDIN_BUF%%$'\n'*}
  TRAJ_LOCAL_SHA=${TRAJ_FIRST#* }
  TRAJ_LOCAL_SHA=${TRAJ_LOCAL_SHA%% *}
  TRAJ_REST=${TRAJ_FIRST#* * }
  TRAJ_REST=${TRAJ_REST#* }
  TRAJ_REMOTE_SHA=${TRAJ_REST%% *}
  case "$TRAJ_REMOTE_SHA" in
    '' | 0000000000000000000000000000000000000000) TRAJ_BASE=origin/main ;;
    *) TRAJ_BASE=$TRAJ_REMOTE_SHA ;;
  esac
  TRAJ_DIFF=$(mktemp)
  # Two dots: the rule only reads ADDED lines, so base-only lines appearing as
  # deletions is harmless, and this avoids needing a merge-base.
  if git diff "$TRAJ_BASE" "${TRAJ_LOCAL_SHA:-HEAD}" > "$TRAJ_DIFF" 2>/dev/null; then
    if ! gate_run trajectory node scripts/check-trajectory.mjs --diff "$TRAJ_DIFF" --enforce; then
      rm -f "$TRAJ_DIFF"
      echo "Trajectory gate blocked the push. Fix the findings above." >&2
      exit 1
    fi
  else
    # Recorded, not just printed: a gate that did not run must be
    # distinguishable from a gate that passed when the ledger is read back.
    echo "Trajectory gate: could not build the pushed diff — not evaluated." >&2
    gate_skip trajectory "could not build the pushed diff"
  fi
  rm -f "$TRAJ_DIFF"
else
  echo "Trajectory gate: node not found on PATH — skipping (not evaluated on this push)." >&2
  gate_skip trajectory "node not found on PATH"
fi

# === Alert contract gate ===
if command -v node >/dev/null 2>&1; then
  gate_run alerts node scripts/check-alert-contract.mjs || exit 1
else
  gate_skip alerts "node not found on PATH"
fi

# === Skills-layer gate (fail-closed on findings, fail-open when pnpm absent) ===
# Runs validate:skills, test:skills, biome check scripts/skills skills and
# check-rules:gate only when the push touches a skills-layer path.  Mirrors
# the path filter of .github/workflows/skills.yml so local and CI agree on
# when the gate fires.  Cheap (~5 s); blocks first so CI never sees a broken
# skills layer.
#
# Conditional: only when the stdin includes a ref line whose diff against the
# remote target changes a skills-layer path (defined by SKILLS_LAYER_PATTERNS
# in scripts/hooks/skills-gate-lib.sh).  New branches (remote sha all-zeros)
# diff against origin/main; if origin/main is unavailable the gate still
# runs — the operation is cheap and fail-safe.
if command -v pnpm &>/dev/null; then
  # shellcheck source=./skills-gate-lib.sh
  . "$(dirname "$0")/skills-gate-lib.sh"
  if printf '%s\n' "$STDIN_BUF" | push_touches_skills_layer; then
    # Determine baseline: remote sha for updates, origin/main for new branches.
    _SKILLS_BASELINE=""
    while IFS=' ' read -r _LR LOCAL_SHA _RR REMOTE_SHA; do
      [ -z "$LOCAL_SHA" ] && continue
      [ "$LOCAL_SHA" = "0000000000000000000000000000000000000000" ] && continue
      [ "$REMOTE_SHA" = "0000000000000000000000000000000000000000" ] && {
        _SKILLS_BASELINE=$(git rev-parse --verify --quiet origin/main 2>/dev/null || echo "HEAD")
        break
      }
      if [ -n "$REMOTE_SHA" ] && [ "$REMOTE_SHA" != "0000000000000000000000000000000000000000" ]; then
        _SKILLS_BASELINE="$REMOTE_SHA"
        break
      fi
    done <<< "$STDIN_BUF"
    [ -z "$_SKILLS_BASELINE" ] && _SKILLS_BASELINE="HEAD"
    if ! skills_layer_gate "$_SKILLS_BASELINE"; then
      echo "Skills-layer gate blocked the push." >&2
      exit 1
    fi
  else
    echo "Skills-layer gate skipped: push does not touch the skills layer."
  fi
else
  echo "WARNING: pnpm not found on PATH — skipping skills-layer gate."
fi

# === Type-check gate (fail-hard) ===
# Catches type regressions before they reach the remote.
#
# The gate below validates the WORKING TREE, and a push can publish a different
# commit: `git push origin some-other-branch` from an unrelated checkout runs
# this hook against the checkout, not against the branch being published. That
# is exactly how a broken `main` got pushed (and merged) unnoticed, because CI
# cannot afford to re-check it (docs/runbooks/ci-runners.md). So when the ref
# being pushed is neither HEAD nor an ancestor of HEAD, block instead of
# reporting a pass for a tree nobody is publishing.
if [ -n "$STDIN_BUF" ]; then
  _HEAD_SHA="$(git rev-parse HEAD 2>/dev/null || true)"
  while IFS=' ' read -r LOCAL_REF LOCAL_SHA_TO_PUSH _REMOTE_REF _REMOTE_SHA; do
    [ -z "$LOCAL_SHA_TO_PUSH" ] && continue
    # All-zeros = deleting a remote ref; there is nothing to type-check.
    [ "$LOCAL_SHA_TO_PUSH" = "0000000000000000000000000000000000000000" ] && continue
    [ "$LOCAL_SHA_TO_PUSH" = "$_HEAD_SHA" ] && continue
    if git merge-base --is-ancestor "$LOCAL_SHA_TO_PUSH" HEAD 2>/dev/null; then
      echo "Type-check note: pushing $LOCAL_SHA_TO_PUSH, an ancestor of HEAD; validating HEAD (a superset)." >&2
      continue
    fi
    echo "Type-check gate blocked the push." >&2
    echo "  You are publishing commit $LOCAL_SHA_TO_PUSH (ref $LOCAL_REF)" >&2
    echo "  but the working tree is at $_HEAD_SHA." >&2
    echo "  This gate validates the working tree, so it would have passed a tree" >&2
    echo "  that is not the one being published." >&2
    echo "  Check out the branch you are pushing (or push from its worktree) and retry." >&2
    exit 1
  done <<< "$STDIN_BUF"
fi

# === Parallel gate batch: type-check, affected-tests, DRY, dead-code, Semgrep ===
# These gates are independent readers, so overlapping them spends the
# slowest one's time instead of the sum. Measured on this machine 2026-11-05:
# type-check 21.5 s, DRY new-clones 2.8 s, affected-tests 0.1 s, Semgrep 31.9 s,
# knip 2.0 s.
#
# Safe to overlap because no two write the same path: type-check writes
# .tsbuildinfo and .next/types, and both jscpd (.jscpd.json) and Semgrep
# (--exclude .next --exclude dist) ignore those trees.
#
# gate_batch_add takes a command and its arguments as SEPARATE arguments
# (`( "$@" ... )`); one quoted string would be looked up as a single binary
# name. Shell constructs therefore go through `sh -c`.
#
# The Semgrep half lives in semgrep-gate-lib.sh: the changed-file selection,
# the scan and its deferred decision are one responsibility and were pushing
# this file past the size gate that says a hook must be readable whole.
. "$(dirname "$0")/semgrep-gate-lib.sh"

PUSH_STDIN_FILE="$(mktemp)"
printf '%s' "$STDIN_BUF" >"$PUSH_STDIN_FILE"
SEMGREP_OUT_FILE="$(mktemp)"
SEMGREP_RC_FILE="$(mktemp)"
SEMGREP_LIST_FILE="$(mktemp)"
SEMGREP_BLOCK=0
export PYTHONUTF8=1

semgrep_prepare "$STDIN_BUF" "$SEMGREP_LIST_FILE"

gate_batch_start
if command -v pnpm &>/dev/null; then
  gate_batch_add type-check sh -c \
    'pnpm type-check || { echo "Type-check failed. Fix type errors before pushing."; exit 1; }'
else
  echo "WARNING: pnpm not found on PATH — skipping type-check gate." >&2
  gate_skip type-check "pnpm not on PATH"
fi

if command -v pnpm &>/dev/null; then
  gate_batch_add affected-tests sh -c \
    'node scripts/check-affected-tests.mjs < "$1" || exit 1' \
    _ "$PUSH_STDIN_FILE"
else
  echo "WARNING: pnpm not found on PATH — skipping affected-tests gate." >&2
  gate_skip affected-tests "pnpm not on PATH"
fi

if command -v pnpm &>/dev/null && git rev-parse --verify --quiet origin/main &>/dev/null; then
  gate_batch_add dry-new-clones sh -c \
    '. "$1"; dry_new_clones_gate "pnpm test:dry:gate"' \
    _ "$(dirname "$0")/dry-gate-lib.sh"
else
  echo "WARNING: pnpm or origin/main unavailable — skipping DRY new-clones gate." >&2
  gate_skip dry-new-clones "pnpm or origin/main unavailable"
fi

# Knip resolves real imports, so it catches the class Biome and tsc cannot: a
# file or export nothing reaches. The baseline makes it new-code-only, the same
# shape as the DRY gate above.
#
# The baseline check comes first: without it the gate exits 2 and the message
# below would blame "new dead code" for what is actually a missing file.
if [ ! -f .knip-baseline.json ]; then
  echo "WARNING: .knip-baseline.json is missing — skipping dead-code gate." >&2
  echo "  Generate it with: pnpm check:dead-code:baseline" >&2
  gate_skip dead-code "no baseline file"
elif command -v pnpm &>/dev/null; then
  # rc 1 = new dead code; rc 2 = run the gate could not trust. Both block.
  gate_batch_add dead-code sh -c 'pnpm check:dead-code:gate || exit 1'
else
  echo "WARNING: pnpm not found on PATH — skipping dead-code gate." >&2
  gate_skip dead-code "pnpm not on PATH"
fi

# Semgrep's decision (pass / find / crash-skip) runs AFTER TruffleHog, so the
# secret scan always runs even when Semgrep found something. The scan writes
# its JSON report and exit code to files for that later decision, and the batch
# member always exits 0 so a finding does not fail the batch itself.
if command -v semgrep &>/dev/null; then
  if [ "$SEMGREP_FILE_COUNT" -eq 0 ] && [ "$SEMGREP_WHOLE_TREE" -eq 0 ]; then
    echo "Semgrep: no changed .ts/.tsx/.sol files in this push — nothing to scan." >&2
    gate_skip semgrep "no changed source files in this push"
  else
    # Tells semgrep_decide that an empty rc file means the member DIED, not
    # that the caller skipped the gate. Without it the crash leaves no ledger
    # row at all.
    SEMGREP_BATCH_ADDED=1
    gate_batch_add_silent semgrep sh -c \
      '. "$1"; shift; semgrep_scan_body "$@"' \
      _ "$(dirname "$0")/semgrep-gate-lib.sh" \
      "$SEMGREP_OUT_FILE" "$SEMGREP_RC_FILE" "$SEMGREP_LIST_FILE" "$SEMGREP_WHOLE_TREE"
  fi
else
  echo "Semgrep NOT INSTALLED. Install it to enable the pre-push security scan." >&2
  echo "Install: pip install semgrep" >&2
  echo "Security gate skipped — this is a WARN, not a block." >&2
  gate_skip semgrep "semgrep not installed"
fi

if ! gate_batch_join; then
  echo "A pre-push gate blocked the push. Fix the findings above and retry." >&2
  exit 1
fi
rm -f "$PUSH_STDIN_FILE" "$SEMGREP_LIST_FILE"

# === AssemblyScript compile gate (fail-hard when the subgraph is touched) ===
# CI runs `graph codegen/build/test` for subgraph/** (subgraph.yml), but a paid-tier
# spending limit can stop every job, and the account is on the free tier. That is how
# a subgraph that does not COMPILE reached main: `lint/style/useImportType` rewrote
# value imports as `import type`, valid TypeScript but invalid AssemblyScript, and
# 3,060 green tests said nothing because no gate ran `asc` locally. Textual guards
# (scripts/check-assemblyscript-syntax.mjs) cover one damage family; the compiler
# covers all of them, so the compiler must run before a push can publish it.
if command -v pnpm &>/dev/null; then
  # `|| true` is load-bearing, not decoration: under `set -euo pipefail` a
  # command substitution takes the pipeline's exit status, and grep exits 1 on
  # no match (SIGPIPE from head -1). Without it the hook died silently before
  # any push. Skipping must be loud, never fatal.
  subgraph_diffs() { git diff --name-only "$@" -- subgraph/ 2>/dev/null || true; }
  SUBGRAPH_CHANGED="$( { subgraph_diffs HEAD; subgraph_diffs origin/main...HEAD; } | sort -u | grep -E '\.ts$' | head -1 || true)"
  if [ -n "$SUBGRAPH_CHANGED" ]; then
    echo "Running AssemblyScript compile gate (subgraph touched by $SUBGRAPH_CHANGED)..."
    if ! gate_run subgraph-build pnpm --filter @cryptoduels/subgraph build 2>&1; then
      echo "AssemblyScript compile gate failed. The subgraph does not build; fix it before pushing." >&2
      echo "  Note: asc rejects TypeScript-only syntax (import type, inline { type X })." >&2
      exit 1
    fi
    echo "AssemblyScript compile gate passed (asc compiled the mapping)."
  else
    echo "AssemblyScript compile gate: skipped (no subgraph/** .ts in this push)."
  fi
else
  echo "WARNING: pnpm not found on PATH — skipping AssemblyScript compile gate." >&2
fi

# === Affected-tests gate (fail-hard on test failure, fail-open on tool/remote failure) ===
# Runs only the tests impacted by what is being pushed. The CI quota (2,000 min/mo,
# exhausted Sep 2026) forbids pull_request test triggers, so a local gate is the
# only way to verify tests before merge. Affected tests use vitest --related for
# granularity (~7-22s vs full suite minutes).
#
# Fail-open: when pnpm is missing, origin/main is unavailable (new branch), or
# the script itself fails to run, the gate emits a WARNING and continues.

# === TruffleHog: repository-wide secret scan ===
if command -v trufflehog &>/dev/null; then
  echo "TruffleHog: scanning for verified secrets..."

  # Use the versioned exclude file at the repository root.
  TRUFFLE_EXCLUDES="$(pwd)/.trufflehogignore"
  if [ ! -f "$TRUFFLE_EXCLUDES" ]; then
    echo "TruffleHog exclude list missing at $TRUFFLE_EXCLUDES — refusing to run the scan unexcluded." >&2
    exit 1
  fi

  # TruffleHog is a NATIVE binary: under MSYS/Git-Bash the POSIX form above
  # (/y/cryptoduels/...) is not a path it can open. It fails with "unable to open
  # filter file", which silently disables every exclusion, so the scan then
  # reports pre-existing findings the file exists to allow — a gate that blocks a
  # clean push at random. Translate it when the helper is available; on
  # Linux/macOS (CI, contributors) cygpath does not exist and the POSIX path is
  # already the native one, so this is a no-op there.
  if command -v cygpath &>/dev/null; then
    TRUFFLE_EXCLUDES="$(cygpath -w "$TRUFFLE_EXCLUDES")"
  fi

  if [ -z "$STDIN_BUF" ]; then
    # No stdin: cannot determine refs — fall back to full history scan.
    echo "TruffleHog: empty stdin, falling back to full history scan..." >&2
    if ! gate_run trufflehog trufflehog git file://. --results=verified --fail -x "$TRUFFLE_EXCLUDES"; then
      echo "TruffleHog found verified secrets. Fix them before pushing." >&2
      exit 1
    fi
  else
    # Process each ref line from stdin: <local ref> <local sha> <remote ref> <remote sha>
    # Dedupe scan ranges so the same commit range is scanned only once
    # (e.g. pushing a tag and a branch that share the same range — finding 15).
    _SEEN_RANGES=""
    SCAN_PERFORMED=0
    while IFS=' ' read -r LOCAL_REF LOCAL_SHA _REMOTE_REF REMOTE_SHA; do
      [ -z "$LOCAL_SHA" ] && continue
      [ -z "$REMOTE_SHA" ] && continue

      # All-zeros remote sha = new branch → full history scan (once only).
      if [ "$REMOTE_SHA" = "0000000000000000000000000000000000000000" ]; then
        if [[ "$_SEEN_RANGES" != *full* ]]; then
          _SEEN_RANGES="$_SEEN_RANGES|full"
          echo "TruffleHog: new branch ($LOCAL_SHA), scanning full history..." >&2
          if ! gate_run trufflehog trufflehog git file://. --results=verified --fail -x "$TRUFFLE_EXCLUDES"; then
            echo "TruffleHog found verified secrets. Fix them before pushing." >&2
            exit 1
          fi
          SCAN_PERFORMED=1
        fi
        break
      fi

      # Dedupe: skip if we already scanned this range.
      _RANGE_KEY="${REMOTE_SHA}..${LOCAL_SHA}"
      case "$_SEEN_RANGES" in
        *"|${_RANGE_KEY}"*|"${_RANGE_KEY}|"*|"${_RANGE_KEY}")
          echo "TruffleHog: range $_RANGE_KEY already scanned for $LOCAL_REF — skipping."
          continue
          ;;
      esac
      _SEEN_RANGES="$_SEEN_RANGES|${_RANGE_KEY}"

      # Count commits to scan.
      N=$(git rev-list --count "$REMOTE_SHA".."$LOCAL_SHA" 2>&1) || {
        echo "TruffleHog: rev-list failed for $LOCAL_REF — falling back to full history scan." >&2
        if ! gate_run trufflehog trufflehog git file://. --results=verified --fail -x "$TRUFFLE_EXCLUDES"; then
          echo "TruffleHog found verified secrets. Fix them before pushing." >&2
          exit 1
        fi
        SCAN_PERFORMED=1
        continue
      }
      if [ "$N" -eq 0 ]; then
        echo "TruffleHog: nothing new for $LOCAL_REF — skipping." >&2
        continue
      fi

      echo "TruffleHog: scanning $N new commit(s) for $LOCAL_REF..." >&2
      # --since-commit is the commit to start FROM: trufflehog walks its
      # descendants, so the base must be the remote head — starting at the
      # push tip would scan nothing and let the pushed commits go unchecked
      # (measured: base=tip →0 chunks, base=remote → the new commit).
      if ! trufflehog git file://. --since-commit="$REMOTE_SHA" --max-depth="$N" --results=verified --fail -x "$TRUFFLE_EXCLUDES"; then
        echo "TruffleHog found verified secrets. Fix them before pushing." >&2
        exit 1
      fi
      SCAN_PERFORMED=1
    done <<< "$STDIN_BUF"

    if [ "$SCAN_PERFORMED" -eq 0 ]; then
      echo "TruffleHog: no refs with new commits to scan." >&2
    fi
  fi

  echo "TruffleHog: no verified secrets found."
else
  echo "WARNING: trufflehog not installed. Install it to enable pre-push secret scanning." >&2
  echo "Install: brew install trufflehog | go install github.com/trufflesecurity/trufflehog/v3@latest" >&2
fi

# Semgrep's decision, deferred until every other scan has run: the secret scan
# must always execute even when Semgrep found something. semgrep_decide sets
# SEMGREP_BLOCK and records the outcome in the ledger.
semgrep_decide "$SEMGREP_OUT_FILE" "$SEMGREP_RC_FILE"

if [ "$SEMGREP_BLOCK" -eq 1 ]; then
  echo "Semgrep found security issues — push blocked. Fix them before pushing." >&2
  exit 1
fi
