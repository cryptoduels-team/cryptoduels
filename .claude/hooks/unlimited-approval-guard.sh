#!/usr/bin/env bash
# unlimited-approval-guard.sh — PreToolUse hook for Write/Edit
# Bloquea approve() con cantidad ilimitada (BLOCKER security).
# Patterns: MaxUint256, type(uint256).max, 2**256-1, 0xff... (64 chars).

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

case "$FILE_PATH" in
  *.test.*|*.spec.*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
  */docs/*) exit 0 ;;
esac

case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.sol) ;;
  *) exit 0 ;;
esac

# Detectar approve() con cantidad ilimitada (en uso real, no en docs)
# Filtrar líneas que documentan el anti-patrón (NEVER / @security / prohibido).
SAFE_FILTER='NEVER|anti.?pattern|prohibido|do not use|don.t use|deprecated|@security'

# El archivo debe mencionar approve/allowance para que sea relevante
if ! echo "$CONTENT" | grep -qE '(approve|allowance|Allowance)'; then
  exit 0
fi

REAL_HITS=$(echo "$CONTENT" | grep -nE 'MaxUint256|maxUint256|MAX_UINT256' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "Approve con MaxUint256 detectado en $FILE_PATH (BLOCKER security: AGENTS.md prohíbe unlimited approval — usa exact approval por entry fee). Si la wallet se compromete, vacían todo el balance USDC en lugar de la cantidad del duelo."
  exit 0
fi

REAL_HITS=$(echo "$CONTENT" | grep -nE 'type\s*\(\s*uint256\s*\)\s*\.\s*max' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "Approve con type(uint256).max en $FILE_PATH (BLOCKER security): usa exact approval por entry fee. Riesgo: vaciado total si la key se compromete."
  exit 0
fi

REAL_HITS=$(echo "$CONTENT" | grep -nE '0[xX][fF]{60,}' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "Approve con 0xff..ff (cercano a uint256 max) en $FILE_PATH (BLOCKER security): usa exact approval. Vaciado total si key compromete."
  exit 0
fi

REAL_HITS=$(echo "$CONTENT" | grep -nE '2\s*\*\*\s*256\s*-\s*1' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "Approve con 2**256-1 en $FILE_PATH (BLOCKER security): usa exact approval por entry fee."
  exit 0
fi

exit 0
