#!/usr/bin/env bash
# Validate conventional commit message format.
# Event: PreToolUse(Bash) | if: Bash(git commit *)

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed\"}" >&1; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  COMMAND=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

# Extract the FIRST -m "message" or -m 'message' (subject, not body/trailer).
# IMPORTANT: bash regex via =~ binds to the LEFTMOST match. The previous sed
# implementation used a greedy `.*-m "..."` that captured the LAST -m flag,
# which in standard multi-`-m` invocations is a Co-Authored-By trailer rather
# than the conventional commit subject. The negated character class [^"]* is
# already non-backtracking (bounded by the closing quote), so combined with
# bash's leftmost-match semantics we always extract the subject.
# DO NOT replace this with a greedy `.*` regex.
# See __tests__/conventional-commit-check.test.sh T2 for regression coverage.
MSG=""
if [[ "$COMMAND" =~ -m[[:space:]]+\"([^\"]*)\" ]]; then
  MSG="${BASH_REMATCH[1]}"
elif [[ "$COMMAND" =~ -m[[:space:]]+\'([^\']*)\' ]]; then
  MSG="${BASH_REMATCH[1]}"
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
