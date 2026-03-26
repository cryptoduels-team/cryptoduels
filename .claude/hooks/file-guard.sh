#!/usr/bin/env bash
# file-guard.sh — PreToolUse hook for Read/Write/Edit
# Guard: ensure jq is in PATH (Chocolatey on Windows)
export PATH="/c/ProgramData/chocolatey/bin:$PATH"
# Enforces .agentignore rules

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

case "$TOOL" in
  Read|Write|Edit) ;;
  *) echo '{"decision":"allow"}'; exit 0 ;;
esac

FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')

if [ -z "$FILE" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

PROJECT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
IGNOREFILE="$PROJECT_DIR/.agentignore"

if [ ! -f "$IGNOREFILE" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Get basename and relative path
BASENAME=$(basename "$FILE")
FILE_NORM=$(echo "$FILE" | sed 's|\\|/|g')
PROJECT_NORM=$(echo "$PROJECT_DIR" | sed 's|\\|/|g')
# Strip prefix case-insensitively
RELPATH=$(echo "$FILE_NORM" | sed "s|^$PROJECT_NORM/||I")

while IFS= read -r pattern || [ -n "$pattern" ]; do
  # Skip comments and empty lines
  [[ "$pattern" =~ ^#.*$ ]] && continue
  [[ -z "$pattern" ]] && continue
  pattern=$(echo "$pattern" | xargs) # trim whitespace

  # Check if file matches pattern
  if [[ "$BASENAME" == $pattern ]] || [[ "$RELPATH" == $pattern ]] || [[ "$FILE" == *"$pattern"* ]]; then
    echo "{\"decision\":\"block\",\"reason\":\"File protected by .agentignore: $pattern\"}"
    exit 0
  fi
done < "$IGNOREFILE"

echo '{"decision":"allow"}'
