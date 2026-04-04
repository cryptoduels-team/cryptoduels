#!/usr/bin/env bash
# Detect hex color literals in TSX files (should use design tokens).
# Event: PostToolUse(Write|Edit) | if: Edit(apps/web/**/*.tsx)

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

if [ -z "$FILE_PATH" ] || [ ! -f "$FILE_PATH" ]; then exit 0; fi

# Skip test files
case "$FILE_PATH" in *.test.*|*.spec.*) exit 0 ;; esac

# Search for hex colors in className props (not in inline style boxShadow which is acceptable)
HEX_MATCHES=$(grep -n '#[0-9a-fA-F]\{3,8\}' "$FILE_PATH" | grep -i 'className' | head -5)

if [ -n "$HEX_MATCHES" ]; then
  ESCAPED=$(echo "$HEX_MATCHES" | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
  echo "{\"systemMessage\": \"WARNING: Hex color literals found in className (use design tokens instead):\\n$ESCAPED\"}"
fi
