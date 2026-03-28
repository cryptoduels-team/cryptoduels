#!/usr/bin/env bash
# Validate conventional commit message format.
# Event: PreToolUse(Bash) | if: Bash(git commit *)

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

# Extract the commit message from -m "message" or -m 'message'
MSG=$(echo "$COMMAND" | sed -n 's/.*-m "\([^"]*\)".*/\1/p')

# If no -m flag (might be HEREDOC or amend), allow
if [ -z "$MSG" ]; then exit 0; fi

# Conventional commit regex: type(scope): description
# Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build
if echo "$MSG" | grep -qE '^(feat|fix|chore|docs|refactor|test|style|perf|ci|build)(\([a-z0-9_-]+\))?(!)?: .+'; then
  exit 0
fi

echo "BLOCKED: Commit message does not follow conventional commits format."
echo "Expected: type(scope): description"
echo "Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build"
echo "Got: $MSG"
exit 2
