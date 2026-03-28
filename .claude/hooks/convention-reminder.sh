#!/usr/bin/env bash
# Emit directory-specific convention reminders on file edit.
# Event: PostToolUse(Write|Edit)

# Read tool input from stdin
INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | grep -oP '"file_path"\s*:\s*"([^"]+)"' | head -1 | sed 's/.*"file_path"\s*:\s*"//;s/"$//')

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

exit 0
