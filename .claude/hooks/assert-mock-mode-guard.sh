#!/usr/bin/env bash
# assert-mock-mode-guard.sh — PostToolUse hook for Write/Edit
# Verifica que archivos mock con MOCK_* exports llamen a assertMockMode() (BLOCKER en AGENTS.md).
# Sin la guard, mock data ejecutaría en builds de producción mostrando balances/results falsos.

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

# Solo aplicar a archivos que parecen mock module (no tests, no consumers)
case "$FILE_PATH" in
  *.test.*|*.spec.*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
  *.ts|*.tsx|*.js|*.jsx) ;;
  *) exit 0 ;;
esac

# Heurística: archivos con MOCK_* exports en nombre o contenido = módulo mock
IS_MOCK_MODULE=false
case "$(basename "$FILE_PATH")" in
  mock*|*-mock.*|*Mock*) IS_MOCK_MODULE=true ;;
esac

if ! $IS_MOCK_MODULE; then
  if grep -qE '^export\s+(const|let|var|function)\s+MOCK_' "$FILE_PATH" 2>/dev/null; then
    IS_MOCK_MODULE=true
  fi
fi

$IS_MOCK_MODULE || exit 0

# Verificar que assertMockMode se llame al menos una vez
if ! grep -qE 'assertMockMode\s*\(' "$FILE_PATH" 2>/dev/null; then
  hook_emit_warning "[$HOOK_NAME] $FILE_PATH parece módulo mock (MOCK_* exports o nombre 'mock') pero no llama a assertMockMode() (BLOCKER en AGENTS.md). Añade 'assertMockMode();' al scope del módulo para prevenir ejecución en producción."
  exit 0
fi

exit 0
