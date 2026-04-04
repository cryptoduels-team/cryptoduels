#!/bin/bash
# Hook: Remind to run skill-sync when skills are modified
# Trigger: PostToolUse on Write|Edit matching .claude/skills/

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)
# Normalize backslashes to forward slashes for Windows compatibility
FILE_PATH=$(echo "$INPUT" | sed 's|\\\\|/|g; s|\\|/|g' | grep -oE '"file_path":"[^"]*"' | head -1 | sed 's/"file_path":"//;s/"//')

# Only trigger on SKILL.md files
if echo "$FILE_PATH" | grep -qiE "\.claude/skills/.*/SKILL\.md$"; then
  echo "{\"systemMessage\":\"Skill modified: $FILE_PATH. Remember to run /skill-sync to update AGENTS.md tables.\"}"
fi
