#!/usr/bin/env bash
# bigint-math-order-guard.sh — PostToolUse hook for Write/Edit
# Detecta `a * (b / c)` en contextos BigInt (BLOCKER: divide-before-multiply pierde precisión).
# Patrón seguro: (a * b) / c. Sólo WARN — false positives posibles con tipos no-BigInt.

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
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  FILE_PATH=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

case "$TOOL" in Write|Edit) ;; *) exit 0 ;; esac
[ -z "$FILE_PATH" ] && exit 0
[ ! -f "$FILE_PATH" ] && exit 0

case "$FILE_PATH" in
  *.test.*|*.spec.*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
  *.ts|*.tsx|*.js|*.jsx) ;;
  *) exit 0 ;;
esac

# Sólo escanear si el archivo usa BigInt / parseUnits / USDC math
USES_BIGINT=false
if grep -qE 'BigInt\s*\(|parseUnits|formatUnits|\bn\b' "$FILE_PATH" 2>/dev/null || \
   grep -qE '[0-9]+n\b' "$FILE_PATH" 2>/dev/null; then
  USES_BIGINT=true
fi

$USES_BIGINT || exit 0

# Detectar: <var> * (<expr> / <expr>)
# Match agresivo, suficiente para WARN
DANGER=$(grep -nE '[a-zA-Z_$][a-zA-Z0-9_$]*\s*\*\s*\([^)]+\/[^)]+\)' "$FILE_PATH" 2>/dev/null | head -3 || true)

if [ -n "$DANGER" ]; then
  ESCAPED=$(echo "$DANGER" | sed ':a;N;$!ba;s/\n/ | /g')
  hook_emit_warning "[$HOOK_NAME] Posible divide-before-multiply en $FILE_PATH (BLOCKER en AGENTS.md: BigInt math debe ser '(a*b)/c', no 'a*(b/c)' — early truncation pierde precisión en USDC). Revisa: $ESCAPED"
  exit 0
fi

exit 0
