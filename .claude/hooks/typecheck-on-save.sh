#!/usr/bin/env bash
# typecheck-on-save.sh — PostToolUse hook for Write/Edit
# Lightweight syntax check using Biome's parser (not full tsc).

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse tool name — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ "$TOOL" != "Write" ] && [ "$TOOL" != "Edit" ]; then
  exit 0
fi

# Parse file_path
if command -v jq &>/dev/null; then
  FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
else
  FILE=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ -z "$FILE" ]; then
  exit 0
fi

# Only TypeScript source files
if ! echo "$FILE" | grep -qEi '\.(ts|tsx)$'; then
  exit 0
fi

# Skip non-source files
if echo "$FILE" | grep -qEi '(\.d\.ts|\.test\.|\.spec\.|node_modules|\.next)'; then
  exit 0
fi

if ! command -v pnpm &>/dev/null; then
  echo "{\"systemMessage\": \"[HOOK WARNING] $HOOK_NAME: pnpm not installed. Type check skipped.\"}"
  exit 0
fi

# Use Biome check (fast — parser only, no full type resolution)
if [ -f "biome.json" ]; then
  ERRORS=$(pnpm exec biome check --no-errors-on-unmatched "$FILE" 2>&1 | grep -i "error\|invalid" | head -5)
  if [ -n "$ERRORS" ]; then
    ERRORS_ESCAPED=$(echo "$ERRORS" | sed 's/"/\\"/g' | tr '\n' ' ')
    echo "{\"systemMessage\":\"Biome errors in $(basename "$FILE"): ${ERRORS_ESCAPED}\"}"
  fi
fi

# Dead import detection
UNUSED=$(pnpm exec biome lint --only=lint/correctness/noUnusedImports "$FILE" 2>&1 | head -5)
if [ -n "$UNUSED" ] && echo "$UNUSED" | grep -q "noUnusedImports"; then
  UNUSED_ESCAPED=$(echo "$UNUSED" | sed 's/"/\\"/g' | tr '\n' ' ')
  echo "{\"systemMessage\":\"Unused imports in $(basename "$FILE"): ${UNUSED_ESCAPED}\"}"
fi
