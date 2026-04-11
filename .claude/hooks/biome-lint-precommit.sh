#!/usr/bin/env bash
# Biome lint gate — blocks commits with lint errors in staged files.
# Event: PreToolUse(Bash) | if: Bash(git commit *)

HOOK_NAME="$(basename "$0")"
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] $HOOK_NAME failed — check hook-errors.log\"}" >&1; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  COMMAND=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

# Only trigger on git commit (not amend, not other commands)
if ! echo "$COMMAND" | grep -q "git commit"; then exit 0; fi
if echo "$COMMAND" | grep -q "\-\-amend"; then exit 0; fi

# Get staged files (only JS/TS)
STAGED=$(git diff --cached --name-only --diff-filter=d 2>/dev/null | grep -E '\.(ts|tsx|js|jsx)$' || true)
if [ -z "$STAGED" ]; then exit 0; fi

# Check biome is available (fail-open)
if ! command -v pnpm &>/dev/null; then
  echo "[$(date +%H:%M:%S)] $HOOK_NAME — pnpm not found, skipping lint" >> "$HOOK_LOG" 2>/dev/null
  exit 0
fi

# Run biome lint on staged files only (error level = errors only, not warnings)
set +eE
LINT_OUTPUT=$(echo "$STAGED" | xargs pnpm exec biome lint --max-diagnostics=20 --diagnostic-level=error 2>&1)
LINT_EXIT=$?
set -eE

if [ $LINT_EXIT -eq 0 ]; then
  exit 0
fi

REASON=$(printf '%s' "Biome lint found errors in staged files. Fix lint errors before committing. Run: pnpm exec biome lint --diagnostic-level=error" | sed 's/\\/\\\\/g; s/"/\\"/g')
echo "{\"decision\":\"block\",\"reason\":\"$REASON\"}"
