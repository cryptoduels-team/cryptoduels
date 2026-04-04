#!/usr/bin/env bash
# Scope drift detection: compare planned files vs actually changed files.
# Reads planned files from engram or a local plan file, compares against git diff.
# Usage: bash .claude/hooks/scope-drift.sh [plan-file]

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0

# Get actually changed files from git diff against main
ACTUAL=$(git diff --name-only main...HEAD 2>/dev/null | sort)
if [ -z "$ACTUAL" ]; then
  ACTUAL=$(git diff --name-only HEAD~1 2>/dev/null | sort)
fi

# Try to find plan file
PLAN_FILE="${1:-}"
if [ -z "$PLAN_FILE" ]; then
  # Look for the most recent plan in .claude/plans/
  PLAN_FILE=$(ls -t .claude/plans/*.md 2>/dev/null | head -1)
fi

if [ -z "$PLAN_FILE" ] || [ ! -f "$PLAN_FILE" ]; then
  echo '{"status":"no_plan","message":"No plan file found — cannot detect scope drift"}'
  exit 0
fi

# Extract file paths from the plan (lines that look like file paths)
PLANNED=$(grep -oE '(apps|packages|contracts|docs|\.claude)/[a-zA-Z0-9_./-]+\.(ts|tsx|sol|json|css|md|mjs|sh)' "$PLAN_FILE" | sort -u)

if [ -z "$PLANNED" ]; then
  echo '{"status":"no_files_in_plan","message":"Plan exists but no file paths detected"}'
  exit 0
fi

# Compare
ADDED=$(comm -13 <(echo "$PLANNED") <(echo "$ACTUAL"))
MISSING=$(comm -23 <(echo "$PLANNED") <(echo "$ACTUAL"))

ADDED_COUNT=$(echo "$ADDED" | grep -c '[^[:space:]]' || echo 0)
MISSING_COUNT=$(echo "$MISSING" | grep -c '[^[:space:]]' || echo 0)
PLANNED_COUNT=$(echo "$PLANNED" | grep -c '[^[:space:]]' || echo 0)
ACTUAL_COUNT=$(echo "$ACTUAL" | grep -c '[^[:space:]]' || echo 0)

if [ "$ADDED_COUNT" -eq 0 ] && [ "$MISSING_COUNT" -eq 0 ]; then
  echo "{\"status\":\"clean\",\"planned\":$PLANNED_COUNT,\"actual\":$ACTUAL_COUNT}"
else
  echo "{\"status\":\"drift\",\"planned\":$PLANNED_COUNT,\"actual\":$ACTUAL_COUNT,\"unplanned_files\":$ADDED_COUNT,\"missing_files\":$MISSING_COUNT}"
  if [ "$ADDED_COUNT" -gt 0 ]; then
    echo "Unplanned files:"
    echo "$ADDED" | sed 's/^/  + /'
  fi
  if [ "$MISSING_COUNT" -gt 0 ]; then
    echo "Missing planned files:"
    echo "$MISSING" | sed 's/^/  - /'
  fi
fi
