#!/usr/bin/env bash
# Block npm/yarn commands — pnpm only.
# Event: PreToolUse(Bash) | if: Bash(npm *) or Bash(yarn *)

HOOK_NAME="$(basename "$0")"
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$HOOK_DIR/hook-errors.log"
# shellcheck source=lib/emit.sh
source "$HOOK_DIR/lib/emit.sh"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; hook_emit_warning "[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed"; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  COMMAND=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

case "$COMMAND" in
  npm\ install*|npm\ add*|npm\ ci*|npm\ update*|npm\ remove*)
    hook_emit_deny "Use pnpm instead of npm. Project convention: pnpm only."
    exit 0
    ;;
  yarn\ install*|yarn\ add*|yarn\ remove*)
    hook_emit_deny "Use pnpm instead of yarn. Project convention: pnpm only."
    exit 0
    ;;
esac
