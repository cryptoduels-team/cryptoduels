#!/usr/bin/env bash
# agentation-check.sh — UserPromptSubmit hook
# Polls Agentation HTTP server for pending annotations and injects them
# as context into every user message. Silent if server is down or no pending.

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

AGENTATION_URL="${AGENTATION_URL:-http://localhost:4747}"

response=$(curl -s --max-time 2 "$AGENTATION_URL/pending" 2>/dev/null) || exit 0

count=$(echo "$response" | grep -o '"count":[0-9]*' | grep -o '[0-9]*')

if [ -z "$count" ] || [ "$count" = "0" ]; then
  exit 0
fi

annotations=$(echo "$response" | sed 's/\\n/\n/g')

# Escape for JSON: backslashes, double quotes, newlines
annotations_escaped=$(printf '%s' "$annotations" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')

echo "{\"additionalContext\":\"=== AGENTATION FEEDBACK ($count pending) === ${annotations_escaped} === END AGENTATION FEEDBACK === Address these UI annotations from the user.\"}"
