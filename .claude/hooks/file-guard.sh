#!/usr/bin/env bash
# file-guard.sh — PreToolUse hook for Read/Write/Edit
# Enforces .agentignore rules

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed\"}" >&1; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse tool name — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

case "$TOOL" in
  Read|Write|Edit) ;;
  *) echo '{"decision":"allow"}'; exit 0 ;;
esac

# Parse file_path — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
else
  FILE=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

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
# Strip project prefix (with case-insensitive fallback for Windows paths)
RELPATH="${FILE_NORM#"$PROJECT_NORM/"}"
if [ "$RELPATH" = "$FILE_NORM" ]; then
  # Strip didn't work (case mismatch) — try lowercase comparison
  file_lower=$(echo "$FILE_NORM" | tr '[:upper:]' '[:lower:]')
  project_lower=$(echo "$PROJECT_NORM" | tr '[:upper:]' '[:lower:]')
  if [[ "$file_lower" == "${project_lower}/"* ]]; then
    RELPATH="${FILE_NORM:${#PROJECT_NORM}+1}"
  fi
fi

while IFS= read -r pattern || [ -n "$pattern" ]; do
  # Trim whitespace FIRST so whitespace-only lines are caught by the empty check below
  pattern=$(echo "$pattern" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
  # Skip comments and empty lines (including originally whitespace-only lines)
  [[ "$pattern" =~ ^#.*$ ]] && continue
  [[ -z "$pattern" ]] && continue

  # Check if file matches pattern
  if [[ "$BASENAME" == $pattern ]] || [[ "$RELPATH" == $pattern ]] || [[ "$FILE" == *"$pattern"* ]]; then
    echo "{\"decision\":\"block\",\"reason\":\"File protected by .agentignore: $pattern\"}"
    exit 0
  fi
done < "$IGNOREFILE"

echo '{"decision":"allow"}'
