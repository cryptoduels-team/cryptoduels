#!/usr/bin/env bash
# forward-ref-guard.sh — PreToolUse hook for Write/Edit
# Bloquea forwardRef (BLOCKER en AGENTS.md: obsoleto en React 19).
# React 19 pasa ref directamente como prop.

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
  FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
  CONTENT=$(echo "$INPUT" | jq -r '.tool_input.content // .tool_input.new_string // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  CONTENT=$(echo "$INPUT" | sed -n 's/.*"new_string"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

case "$TOOL" in Write|Edit) ;; *) exit 0 ;; esac
[ -z "$FILE_PATH" ] && exit 0
[ -z "$CONTENT" ] && exit 0

# Frontend code only — settings.json filtra por if:Edit(apps/web/**/*.{tsx,...}),
# aquí solo verificamos extensión y archivos a ignorar.
case "$FILE_PATH" in
  *.test.*|*.spec.*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
esac

case "$FILE_PATH" in
  *.tsx|*.jsx|*.ts|*.js) ;;
  *) exit 0 ;;
esac

# Detectar import o uso real de forwardRef (filtrar docs/anti-pattern lines)
SAFE_FILTER='NEVER|anti.?pattern|prohibido|do not use|don.t use|deprecated|obsoleto|@security'
REAL_HITS=$(echo "$CONTENT" | grep -nE '\bforwardRef\b' | grep -ivE "$SAFE_FILTER" || true)

if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "forwardRef detectado en $FILE_PATH (BLOCKER en AGENTS.md: obsoleto en React 19). Pasa ref directamente como prop: 'function MyComponent({ ref, ...props })' en lugar de 'forwardRef((props, ref) => ...)'."
  exit 0
fi

exit 0
