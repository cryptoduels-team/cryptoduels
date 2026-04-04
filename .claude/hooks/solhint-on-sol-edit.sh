#!/bin/bash
# Hook: Run solhint when .sol files are edited
# Trigger: PostToolUse on Write|Edit matching contracts/**/*.sol

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)

# Parse file_path — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null | sed 's|\\|/|g')
else
  FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1 | sed 's|\\|/|g')
fi

# Only trigger on .sol files in contracts/
if echo "$FILE_PATH" | grep -qiE "contracts/.*\.sol$"; then
  REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null || echo ".")

  # Strip to get path relative to contracts/ dir
  RELATIVE_PATH="${FILE_PATH#$REPO_ROOT/}"
  RELATIVE_PATH="${RELATIVE_PATH#contracts/}"

  cd "$REPO_ROOT/contracts" || exit 0

  # Verify file exists before linting
  if [ ! -f "$RELATIVE_PATH" ]; then
    exit 0
  fi

  if ! command -v npx &>/dev/null; then
    echo "{\"systemMessage\": \"[HOOK WARNING] $HOOK_NAME: npx not installed. Solhint check skipped.\"}"
    exit 0
  fi

  # Run solhint once, capture output and exit code together
  OUTPUT=$(npx solhint "$RELATIVE_PATH" 2>&1)
  EXIT_CODE=$?
  if [ $EXIT_CODE -ne 0 ]; then
    SNIPPET=$(printf '%s' "$OUTPUT" | head -20 | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')
    echo "{\"systemMessage\":\"Solhint errors in ${RELATIVE_PATH}: ${SNIPPET}\"}"
  fi
fi
