#!/usr/bin/env bash
# Validate conventional commit message format.
# Event: PreToolUse(Bash) | if: Bash(git commit *)

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | grep -oP '"command"\s*:\s*"([^"]+)"' | head -1 | sed 's/.*"command"\s*:\s*"//;s/"$//')

# Extract the commit message from -m "message" or -m 'message'
MSG=$(echo "$COMMAND" | grep -oP '(?<=-m\s")[^"]+|(?<=-m\s'"'"')[^'"'"']+')

# If no -m flag (might be HEREDOC or amend), allow
if [ -z "$MSG" ]; then exit 0; fi

# Conventional commit regex: type(scope): description
# Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build
if echo "$MSG" | grep -qP '^(feat|fix|chore|docs|refactor|test|style|perf|ci|build)(\([a-z0-9_-]+\))?(!)?:\s.+'; then
  exit 0
fi

echo "BLOCKED: Commit message does not follow conventional commits format."
echo "Expected: type(scope): description"
echo "Types: feat, fix, chore, docs, refactor, test, style, perf, ci, build"
echo "Got: $MSG"
exit 2
