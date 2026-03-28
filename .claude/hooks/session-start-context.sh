#!/usr/bin/env bash
# Inject project context at session start.
# Event: SessionStart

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

exit 0
