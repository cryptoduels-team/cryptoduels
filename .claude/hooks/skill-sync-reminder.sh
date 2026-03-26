#!/bin/bash
# Hook: Remind to run skill-sync when skills are modified
# Trigger: PostToolUse on Write|Edit matching .claude/skills/

INPUT=$(cat)
# Normalize backslashes to forward slashes for Windows compatibility
FILE_PATH=$(echo "$INPUT" | sed 's|\\\\|/|g; s|\\|/|g' | grep -oE '"file_path":"[^"]*"' | head -1 | sed 's/"file_path":"//;s/"//')

# Only trigger on SKILL.md files
if echo "$FILE_PATH" | grep -qiE "\.claude/skills/.*/SKILL\.md$"; then
  echo "Skill modified: $FILE_PATH"
  echo "Remember to run /skill-sync to update AGENTS.md tables."
fi

exit 0
