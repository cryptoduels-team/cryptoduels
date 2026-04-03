#!/usr/bin/env bash
# Validate conventional commit message format.
# Event: PreToolUse(Bash) | if: Bash(git commit *)

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)

# Extract the commit message from -m "message" or -m 'message'
MSG=$(echo "$COMMAND" | sed -n 's/.*-m "\([^"]*\)".*/\1/p')
if [ -z "$MSG" ]; then
  MSG=$(echo "$COMMAND" | sed -n "s/.*-m '\\([^']*\\)'.*/\\1/p")
fi

# If no -m flag (might be HEREDOC or amend), allow
if [ -z "$MSG" ]; then exit 0; fi

# Conventional commit regex: type(scope): description
# Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build
if echo "$MSG" | grep -qE '^(feat|fix|chore|docs|refactor|test|style|perf|ci|build)(\([a-z0-9_-]+\))?(!)?: .+'; then
  exit 0
fi

MSG_ESCAPED=$(printf '%s' "$MSG" | sed 's/\\/\\\\/g; s/"/\\"/g')
echo "{\"decision\":\"block\",\"reason\":\"Commit message does not follow conventional commits format. Expected: type(scope): description. Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build. Got: ${MSG_ESCAPED}\"}"
exit 0
