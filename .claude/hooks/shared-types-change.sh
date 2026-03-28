#!/usr/bin/env bash
# Warn when shared types change — consumers may need updates.
# Event: PostToolUse(Write|Edit) | if: Edit(packages/shared/**)

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

if [ -z "$FILE_PATH" ]; then exit 0; fi

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0

# Find consumers of this shared file
BASENAME=$(basename "$FILE_PATH")
IMPORTERS=$(grep -rl "@cryptoduels/shared" apps/ --include="*.ts" --include="*.tsx" 2>/dev/null | grep -v node_modules | head -10)

if [ -n "$IMPORTERS" ]; then
  COUNT=$(echo "$IMPORTERS" | wc -l)
  echo "{\"systemMessage\": \"Shared type file changed: $BASENAME. $COUNT consumer files may need updates.\"}"
fi

exit 0
