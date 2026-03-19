#!/usr/bin/env bash
# identity-reinjection.sh — PostToolUse hook
# Re-injects agent identity after context compaction

PROJECT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
IDENTITY_FILE="$PROJECT_DIR/.claude/agent-identity.txt"

if [ ! -f "$IDENTITY_FILE" ]; then
  exit 0
fi

IDENTITY=$(cat "$IDENTITY_FILE" | sed 's/"/\\"/g' | tr '\n' ' ')

if [ -n "$IDENTITY" ]; then
  echo "{\"systemMessage\":\"Agent identity reminder: ${IDENTITY}\"}"
fi

exit 0
