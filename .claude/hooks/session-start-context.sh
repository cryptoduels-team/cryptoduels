#!/usr/bin/env bash
# Inject project context at session start.
# Event: SessionStart

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

cd "$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0

BRANCH=$(git branch --show-current 2>/dev/null)
LAST_COMMITS=$(git log --oneline -5 2>/dev/null)
STATUS=$(git status --short 2>/dev/null | head -10)

CONTEXT="[Session Context]
Branch: $BRANCH
Recent commits:
$LAST_COMMITS"

if [ -n "$STATUS" ]; then
  CONTEXT="$CONTEXT
Uncommitted changes:
$STATUS"
fi

ESCAPED=$(echo "$CONTEXT" | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
echo "{\"systemMessage\": \"$ESCAPED\"}"
