#!/usr/bin/env bash
# identity-reinjection.sh — Notification hook (compact)
# Re-injects agent identity after context compaction

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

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
