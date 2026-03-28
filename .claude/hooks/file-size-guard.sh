#!/usr/bin/env bash
# Warn if edited file exceeds 400-line project maximum.
# Event: PostToolUse(Write|Edit) | if: Edit(**/*.{ts,tsx,sol})

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

if [ -z "$FILE_PATH" ] || [ ! -f "$FILE_PATH" ]; then exit 0; fi

LINES=$(wc -l < "$FILE_PATH" 2>/dev/null)
MAX_LINES=400

if [ "$LINES" -gt "$MAX_LINES" ]; then
  echo "{\"systemMessage\": \"WARNING: $FILE_PATH has $LINES lines (max $MAX_LINES). Consider extracting components or functions.\"}"
fi

exit 0
