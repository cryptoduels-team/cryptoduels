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
  # Add git context
  BRANCH=$(git branch --show-current 2>/dev/null)
  RECENT=$(git log --oneline -3 2>/dev/null | sed 's/"/\\"/g' | tr '\n' ' ')
  GIT_CTX=""
  if [ -n "$BRANCH" ]; then
    GIT_CTX="\\nBranch: ${BRANCH}"
    [ -n "$RECENT" ] && GIT_CTX="${GIT_CTX}\\nRecent: ${RECENT}"
  fi
  echo "{\"systemMessage\":\"Agent identity reminder: ${IDENTITY}${GIT_CTX}\"}"
fi

exit 0
