#!/usr/bin/env bash
# regenerate-tsc-baseline.sh
#
# Regenerates the tsc baseline file for a workspace.
#
# WHY: We track historical tsc errors in a versioned baseline so CI can detect
# regressions (new errors) without blocking incremental cleanup of pre-existing
# errors. After fixing some errors, run this script to update the baseline so
# CI accepts the improved state as the new ceiling.
#
# Usage (from anywhere):
#   bash apps/worker/scripts/regenerate-tsc-baseline.sh             # defaults to apps/worker
#   bash apps/worker/scripts/regenerate-tsc-baseline.sh apps/web    # for apps/web
#
# Or via package.json scripts:
#   pnpm --filter worker run tsc:baseline:update
#   pnpm --filter web run tsc:baseline:update
#
# Output: writes a normalized, sorted, header-commented baseline file at
# <workspace>/.tsc-baseline.txt.

set -euo pipefail

# --- Resolve workspace ---------------------------------------------------------
# Determine the workspace directory. If $1 is provided and is a path, use it.
# Otherwise default to the directory of this script's parent's parent (the
# worker workspace), which matches the legacy invocation pattern.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_WORKSPACE="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKSPACE_DIR="${1:-$DEFAULT_WORKSPACE}"

# Resolve to absolute path so we are robust against relative cwd.
if [ ! -d "$WORKSPACE_DIR" ]; then
  echo "ERROR: workspace directory does not exist: $WORKSPACE_DIR" >&2
  exit 2
fi
WORKSPACE_DIR="$(cd "$WORKSPACE_DIR" && pwd)"

BASELINE_FILE="$WORKSPACE_DIR/.tsc-baseline.txt"
WORKSPACE_NAME="$(basename "$WORKSPACE_DIR")"

echo "==> Regenerating tsc baseline for: $WORKSPACE_DIR"

# --- Run tsc and capture output ------------------------------------------------
# We allow a non-zero exit because tsc exits 1 when there are errors, which is
# exactly what we want to capture. We redirect stderr to stdout so error lines
# are included.
RAW_OUTPUT="$(cd "$WORKSPACE_DIR" && pnpm exec tsc --noEmit 2>&1 || true)"

# --- Normalize -----------------------------------------------------------------
# 1. Keep only lines that look like primary tsc error lines:
#      <relative/path>(<line>,<col>): error TS<digits>: <message>
#    This collapses multi-line continuations (the indented "  Type X is not
#    assignable to ..." follow-ups) into nothing — we only track one line per
#    error site, which is deterministic and stable across TS versions.
# 2. Strip trailing whitespace (CRLF safety on Windows-authored sources).
# 3. Sort lexically for stable diffs.
# 4. Deduplicate identical lines (extremely rare but defensive).
#
# `|| true` tolerates the zero-errors case: POSIX `grep` exits 1 when there
# are no matches, which under `set -o pipefail` would abort the script just
# because the workspace is clean. We want a clean workspace to produce an
# empty NORMALIZED string, not a failure. Do NOT remove this — see also the
# matching guard in check-tsc-baseline.sh.
NORMALIZED="$(printf '%s\n' "$RAW_OUTPUT" \
  | grep -E '^[^[:space:]].*\([0-9]+,[0-9]+\): error TS[0-9]+:' \
  | sed -e 's/[[:space:]]\+$//' \
  | LC_ALL=C sort -u || true)"

ERROR_COUNT="$(printf '%s\n' "$NORMALIZED" | grep -cE '^.+$' || true)"
TIMESTAMP="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

# --- Write baseline ------------------------------------------------------------
{
  echo "# tsc --noEmit baseline for $WORKSPACE_NAME"
  echo "# Generated: $TIMESTAMP"
  echo "# Total errors: $ERROR_COUNT"
  echo "# Purpose: prevent regression while incremental cleanup is in progress."
  echo "# Regenerate: pnpm --filter $WORKSPACE_NAME run tsc:baseline:update"
  echo "# Tracking issue/PR: TBD"
  echo "#"
  echo "# Format: one line per primary tsc error, sorted lexically. Lines"
  echo "# starting with '#' are comments and are ignored by the comparison."
  echo "# Multi-line tsc error continuations are intentionally stripped — we"
  echo "# track the primary error line only for stable, version-portable diffs."
  printf '%s\n' "$NORMALIZED"
} > "$BASELINE_FILE"

echo "==> Wrote $BASELINE_FILE"
echo "==> Total errors captured: $ERROR_COUNT"
