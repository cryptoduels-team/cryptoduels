#!/usr/bin/env bash
# todo-fixme-guard.sh — PreToolUse hook for Bash (git commit *)
# Bloquea commits con TODO/FIXME/XXX nuevos (AGENTS.md: completa o abre issue).

HOOK_NAME="$(basename "$0")"
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
HOOK_LOG="$HOOK_DIR/hook-errors.log"
# shellcheck source=lib/emit.sh
source "$HOOK_DIR/lib/emit.sh"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; hook_emit_warning "[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed"; exit 0' ERR
set -eE
export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
  CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  CMD=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

[ "$TOOL" != "Bash" ] && exit 0
[ -z "$CMD" ] && exit 0

case "$CMD" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac

# Detectar TODO/FIXME/XXX nuevos en líneas añadidas (no preexistentes)
NEW_TODOS=$(git diff --cached --diff-filter=AM 2>/dev/null | \
  grep -E '^\+[^+]' | \
  grep -iE '\b(TODO|FIXME|XXX|HACK):' | \
  head -3 || true)

if [ -n "$NEW_TODOS" ]; then
  ESCAPED=$(echo "$NEW_TODOS" | sed ':a;N;$!ba;s/\n/ | /g')
  hook_emit_deny "TODO/FIXME/XXX/HACK nuevos en staged (AGENTS.md: 'completa el trabajo o abre un issue de GitHub'). Encontrados: $ESCAPED"
  exit 0
fi

exit 0
