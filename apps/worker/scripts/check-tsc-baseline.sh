#!/usr/bin/env bash
# check-tsc-baseline.sh
#
# STATUS (2026-05-01): CURRENTLY UNUSED — RETAINED FOR FUTURE DRIFT.
#   The 5-PR baseline tracking initiative (PRs #193-#198) drove all 3
#   workspaces from 157 errors down to 0. Every workspace is now on a
#   strict `tsc --noEmit` gate (see .github/workflows/type-check.yml).
#   The CI no longer invokes this script and the `.tsc-baseline.txt`
#   files have been removed. We deliberately keep this script (and its
#   companions `regenerate-tsc-baseline.sh` and `test-check-tsc-baseline.sh`)
#   committed so the same proven mechanism is one regen-call away if a
#   future migration injects a fresh batch of errors that has to be
#   drained incrementally without blocking PRs.
#
# Compares current `tsc --noEmit` output against the committed baseline to
# detect TypeScript-error regressions in CI.
#
# Contract:
#   * Reads <workspace>/.tsc-baseline.txt (header lines starting with '#'
#     are skipped).
#   * Runs `pnpm exec tsc --noEmit` in <workspace>, normalizes output the
#     SAME way the regen script does (primary error lines only, sorted).
#   * If current ⊆ baseline → exit 0 (regression-free). If current ⊊ baseline
#     a friendly note suggests regenerating the baseline.
#   * If current ⊄ baseline → prints the regression diff (errors NOT in the
#     baseline) and exits 1.
#
# Usage (from anywhere):
#   bash apps/worker/scripts/check-tsc-baseline.sh             # defaults to apps/worker
#   bash apps/worker/scripts/check-tsc-baseline.sh apps/web    # for apps/web
#
# Or via package.json:
#   pnpm --filter worker run tsc:baseline:check
#   pnpm --filter web run tsc:baseline:check
#
# Exit codes:
#   0 — no regressions (and possibly some errors fixed)
#   1 — regressions detected
#   2 — usage error / baseline missing

set -euo pipefail

# --- Resolve workspace ---------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_WORKSPACE="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKSPACE_DIR="${1:-$DEFAULT_WORKSPACE}"

if [ ! -d "$WORKSPACE_DIR" ]; then
  echo "ERROR: workspace directory does not exist: $WORKSPACE_DIR" >&2
  exit 2
fi
WORKSPACE_DIR="$(cd "$WORKSPACE_DIR" && pwd)"

BASELINE_FILE="$WORKSPACE_DIR/.tsc-baseline.txt"
WORKSPACE_NAME="$(basename "$WORKSPACE_DIR")"

if [ ! -f "$BASELINE_FILE" ]; then
  echo "ERROR: baseline file not found: $BASELINE_FILE" >&2
  echo "       Generate it with: pnpm --filter $WORKSPACE_NAME run tsc:baseline:update" >&2
  exit 2
fi

echo "==> Type-check baseline gate for: $WORKSPACE_NAME"

# --- Read baseline (skip comments) --------------------------------------------
# `|| true` tolerates the zero-errors case throughout this script: POSIX
# `grep` exits 1 when there are no matches, which under `set -o pipefail`
# would abort the script the moment a workspace becomes clean (baseline
# empty, current empty, or no regressions). Do NOT remove the `|| true`
# guards on these grep pipelines.
BASELINE_BODY="$(grep -vE '^#' "$BASELINE_FILE" | grep -vE '^[[:space:]]*$' || true)"
BASELINE_COUNT="$(printf '%s\n' "$BASELINE_BODY" | grep -cE '^.+$' || true)"

# --- Run tsc and normalize current output --------------------------------------
RAW_OUTPUT="$(cd "$WORKSPACE_DIR" && pnpm exec tsc --noEmit 2>&1 || true)"
CURRENT="$(printf '%s\n' "$RAW_OUTPUT" \
  | grep -E '^[^[:space:]].*\([0-9]+,[0-9]+\): error TS[0-9]+:' \
  | sed -e 's/[[:space:]]\+$//' \
  | LC_ALL=C sort -u || true)"
CURRENT_COUNT="$(printf '%s\n' "$CURRENT" | grep -cE '^.+$' || true)"

echo "==> Baseline errors: $BASELINE_COUNT"
echo "==> Current errors:  $CURRENT_COUNT"

# --- Compute regressions: lines in CURRENT but NOT in BASELINE -----------------
# We use a temp dir because `comm` requires sorted files on disk.
TMPDIR_LOCAL="$(mktemp -d)"
trap 'rm -rf "$TMPDIR_LOCAL"' EXIT

printf '%s\n' "$BASELINE_BODY" | LC_ALL=C sort -u > "$TMPDIR_LOCAL/baseline.sorted"
printf '%s\n' "$CURRENT"       | LC_ALL=C sort -u > "$TMPDIR_LOCAL/current.sorted"

# `comm -23` prints lines unique to file1 (current). Both inputs must be
# sorted, which they are. We strip trailing empty lines via grep.
REGRESSIONS="$(LC_ALL=C comm -23 "$TMPDIR_LOCAL/current.sorted" "$TMPDIR_LOCAL/baseline.sorted" | grep -E '^.+$' || true)"
REGRESSION_COUNT="$(printf '%s\n' "$REGRESSIONS" | grep -cE '^.+$' || true)"

# Lines in BASELINE but NOT in CURRENT = errors fixed since baseline (good).
FIXED="$(LC_ALL=C comm -13 "$TMPDIR_LOCAL/current.sorted" "$TMPDIR_LOCAL/baseline.sorted" | grep -E '^.+$' || true)"
FIXED_COUNT="$(printf '%s\n' "$FIXED" | grep -cE '^.+$' || true)"

# --- Verdict ------------------------------------------------------------------
if [ "$REGRESSION_COUNT" -gt 0 ]; then
  echo ""
  echo "FAIL: $REGRESSION_COUNT new TypeScript error(s) detected (regression vs baseline):"
  echo "----------------------------------------------------------------------"
  printf '%s\n' "$REGRESSIONS"
  echo "----------------------------------------------------------------------"
  echo ""
  echo "How to fix:"
  echo "  1. Resolve the new error(s) above in your branch — they were introduced by this PR."
  echo "  2. Do NOT regenerate the baseline to silence them — that defeats the gate."
  echo "  3. If a new error is intentional and unavoidable, justify it in PR review and"
  echo "     regenerate the baseline with: pnpm --filter $WORKSPACE_NAME run tsc:baseline:update"
  exit 1
fi

if [ "$FIXED_COUNT" -gt 0 ]; then
  echo ""
  echo "OK: no regressions. $FIXED_COUNT pre-existing error(s) fixed since baseline."
  echo "    Consider regenerating the baseline so CI tracks the improved state:"
  echo "      pnpm --filter $WORKSPACE_NAME run tsc:baseline:update"
fi

echo ""
echo "OK: type-check baseline gate passed for $WORKSPACE_NAME."
exit 0
