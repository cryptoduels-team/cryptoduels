#!/usr/bin/env bash
# Emit directory-specific convention reminders on file edit.
# Event: PostToolUse(Write|Edit)

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

# Read tool input from stdin
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

if [ -z "$FILE_PATH" ]; then exit 0; fi

# Determine which convention file to load
CONV_DIR="$(dirname "$0")/../conventions"
REMINDER=""

case "$FILE_PATH" in
  */contracts/*)
    [ -f "$CONV_DIR/contracts.md" ] && REMINDER=$(cat "$CONV_DIR/contracts.md")
    ;;
  */apps/web/*)
    [ -f "$CONV_DIR/web.md" ] && REMINDER=$(cat "$CONV_DIR/web.md")
    ;;
  */apps/worker/*)
    [ -f "$CONV_DIR/worker.md" ] && REMINDER=$(cat "$CONV_DIR/worker.md")
    ;;
esac

if [ -n "$REMINDER" ]; then
  # Escape for JSON
  ESCAPED=$(echo "$REMINDER" | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
  echo "{\"systemMessage\": \"[Convention Reminder]\\n${ESCAPED}\"}"
fi
