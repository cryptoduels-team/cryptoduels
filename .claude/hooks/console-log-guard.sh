#!/usr/bin/env bash
# console-log-guard.sh — PreToolUse hook for Bash (git commit *)
# Bloquea commits con console.log staged (AGENTS.md: usa structured logging o quita).
# console.error/warn permitidos (forma de structured logging con JSON).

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

# Get staged files (only added/modified .ts/.tsx/.js/.jsx, excluding tests + scripts + hooks)
STAGED=$(git diff --cached --name-only --diff-filter=AM 2>/dev/null | \
  grep -E '\.(ts|tsx|js|jsx)$' | \
  grep -vE '\.(test|spec)\.' | \
  grep -vE '^(\.claude|scripts|tools)/' | \
  grep -vE '/(test|tests|__tests__|scripts)/' || true)

[ -z "$STAGED" ] && exit 0

HITS=""
for FILE in $STAGED; do
  [ ! -f "$FILE" ] && continue
  # Detect console.log only in staged content (not commented)
  MATCH=$(git diff --cached "$FILE" 2>/dev/null | grep -E '^\+[^+]' | grep -E '\bconsole\.log\b' | head -2 || true)
  if [ -n "$MATCH" ]; then
    HITS="${HITS}${FILE}\n"
  fi
done

if [ -n "$HITS" ]; then
  hook_emit_deny "console.log detectado en archivos staged (AGENTS.md: 'No console.log residual — usa console.error con JSON o quítalo'). Archivos: $(echo -e "$HITS" | tr '\n' ' ')"
  exit 0
fi

exit 0
