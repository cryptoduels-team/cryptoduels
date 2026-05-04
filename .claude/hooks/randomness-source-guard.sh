#!/usr/bin/env bash
# randomness-source-guard.sh — PreToolUse hook for Write/Edit
# Bloquea fuentes de aleatoriedad inseguras (BLOCKER en AGENTS.md).
# Math.random / BigInt(Date.now) / block.timestamp / block.number como seed.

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

# Skip tests, mocks, hooks (que sí pueden usar Math.random para fixtures)
case "$FILE_PATH" in
  *.test.*|*.spec.*) exit 0 ;;
  *mock*|*Mock*|*MOCK*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
  */.claude/*) exit 0 ;;
  */docs/*) exit 0 ;;
esac

case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.sol) ;;
  *) exit 0 ;;
esac

# Filtrar líneas que documentan el anti-patrón (NEVER / @security / prohibido)
# para no bloquear comentarios legítimos como `* @security NEVER use Math.random()`.
SAFE_FILTER='NEVER|anti.?pattern|prohibido|do not use|don.t use|deprecated|@security'

# Math.random — siempre prohibido (en uso real, no en docs)
REAL_HITS=$(echo "$CONTENT" | grep -nE 'Math\.random\s*\(' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "Math.random() detectado en $FILE_PATH (BLOCKER en AGENTS.md: 'NEVER Math.random para seed/randomness — usa crypto.getRandomValues; en producción solo VRF on-chain'). Esta función NO es criptográficamente segura."
  exit 0
fi

# BigInt(Date.now()) — casi siempre seed
REAL_HITS=$(echo "$CONTENT" | grep -nE 'BigInt\s*\(\s*Date\.now\s*\(\s*\)\s*\)' | grep -ivE "$SAFE_FILTER" || true)
if [ -n "$REAL_HITS" ]; then
  hook_emit_deny "BigInt(Date.now()) detectado en $FILE_PATH (BLOCKER: Date.now() está sesgado a pares y corrompe fairness). Para randomness usa VRF; para timestamps usa Date.now() sin envolver en BigInt si necesitas el millis directo."
  exit 0
fi

# Solidity: block.timestamp y block.number como source de randomness
case "$FILE_PATH" in
  *.sol)
    # Detectar uso en contextos de randomness (cerca de "seed", "random", "rand", "winner")
    if echo "$CONTENT" | grep -qE '(block\.(timestamp|number)).*(seed|random|rand|winner|outcome)' || \
       echo "$CONTENT" | grep -qE '(seed|random|rand|winner|outcome).*(block\.(timestamp|number))'; then
      hook_emit_deny "block.timestamp o block.number cerca de seed/random/winner en $FILE_PATH (BLOCKER en AGENTS.md: NUNCA usar block.timestamp/block.number como randomness — miner-influenceable). Usa Ronin VRF."
      exit 0
    fi
    ;;
esac

exit 0
