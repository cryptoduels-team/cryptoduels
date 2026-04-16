#!/bin/bash
# Hook: Run pnpm audit before git commit
# Trigger: PreToolUse on Bash matching "git commit"

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed\"}" >&1; exit 0' ERR
set -eE

INPUT=$(cat)

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  COMMAND=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

# Only trigger on git commit commands
if echo "$COMMAND" | grep -qE "git commit"; then
  cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)" || exit 0

  if ! command -v pnpm &>/dev/null; then
    echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK WARNING] $HOOK_NAME: pnpm not found. Security audit skipped.\"}"
    exit 0
  fi

  AUDIT_EXIT=0
  AUDIT_OUTPUT=$(pnpm audit --audit-level=high 2>&1) || AUDIT_EXIT=$?
  if [ $AUDIT_EXIT -ne 0 ]; then
    # Detect npm audit legacy endpoint retirement (HTTP 410, ERR_PNPM_AUDIT_BAD_RESPONSE).
    # npm retired /-/npm/v1/security/audits; until pnpm migrates to bulk advisory endpoint,
    # treat the retirement signal as a non-blocking warning rather than a blocker.
    if echo "$AUDIT_OUTPUT" | grep -qE "ERR_PNPM_AUDIT_BAD_RESPONSE|410|being retired"; then
      echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK WARNING] $HOOK_NAME: pnpm audit endpoint retired by npm (HTTP 410). Skipping — track pnpm upstream for bulk advisory endpoint support.\"}"
      exit 0
    fi
    SNIPPET=$(echo "$AUDIT_OUTPUT" | head -30 | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')
    echo "{\"decision\":\"block\",\"reason\":\"Security audit failed: ${SNIPPET}\"}"
    exit 0
  fi
fi
