#!/usr/bin/env bash
# Auto-run corresponding test file when source is edited.
# Event: PostToolUse(Write|Edit) | if: Edit(**/*.ts) | async: true

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

if [ -z "$FILE_PATH" ]; then exit 0; fi

# Skip test files themselves and non-TS
case "$FILE_PATH" in *.test.*|*.spec.*|*.d.ts) exit 0 ;; esac

# Derive test file path
TEST_FILE="${FILE_PATH%.ts}.test.ts"
TEST_FILE_TSX="${FILE_PATH%.tsx}.test.tsx"

ACTUAL_TEST=""
[ -f "$TEST_FILE" ] && ACTUAL_TEST="$TEST_FILE"
[ -f "$TEST_FILE_TSX" ] && ACTUAL_TEST="$TEST_FILE_TSX"

if [ -z "$ACTUAL_TEST" ]; then exit 0; fi

if ! command -v npx &>/dev/null; then
  echo "{\"systemMessage\": \"[HOOK WARNING] $HOOK_NAME: npx not installed. Auto-test skipped.\"}"
  exit 0
fi

# Run the test (async, don't block)
cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
RESULT=$(npx vitest run "$ACTUAL_TEST" --reporter=verbose 2>&1 | tail -5)

if echo "$RESULT" | grep -q "failed"; then
  ESCAPED=$(echo "$RESULT" | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
  echo "{\"systemMessage\": \"TEST FAILED for $ACTUAL_TEST:\\n$ESCAPED\"}"
fi
