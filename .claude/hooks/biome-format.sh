#!/usr/bin/env bash
# Biome format-on-save — PostToolUse on Write|Edit

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)

# Parse file_path — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
else
  FILE=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

[[ -z "$FILE" || "$FILE" == "null" ]] && exit 0

# Only format file types Biome supports
if echo "$FILE" | grep -qE '\.(ts|tsx|js|jsx|mjs|cjs|json|jsonc|css)$'; then
  if ! command -v pnpm &>/dev/null; then
    echo "{\"systemMessage\": \"[HOOK WARNING] $HOOK_NAME: pnpm not installed. Formatting skipped.\"}"
    exit 0
  fi
  OUTPUT=$(pnpm exec biome format --write "$FILE" 2>&1)
  if [ $? -ne 0 ]; then
    echo "Biome format failed for $(basename "$FILE"): $OUTPUT"
  fi
fi
