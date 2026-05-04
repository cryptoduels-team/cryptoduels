#!/usr/bin/env bash
# casino-terminology-guard.sh — PreToolUse hook for Write/Edit
# Bloquea vocabulario de casino en código fuente (CLAUDE.md: PROHIBIDAS).
# Allowlist: docs/, *.md (la constitución menciona "casino" para anti-patternlo).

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

# Allow docs (la constitución habla de "casino" como anti-pattern)
case "$FILE_PATH" in
  */docs/*|*.md|*/CHANGELOG*) exit 0 ;;
  */node_modules/*|*/dist/*|*/.next/*) exit 0 ;;
  */.claude/*) exit 0 ;;
esac

# Solo escanear código fuente y contracts
case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.sol) ;;
  *) exit 0 ;;
esac

# Vocabulario casino — dos patrones combinados:
#   P1 (case-insensitive): standalone + snake_case + camelCase prefix
#       'bet', 'BET', 'BET_AMOUNT', 'betAmount', 'BetAmount', 'betting'
#       Rechaza: 'between', 'betray', 'alphabet', 'betide'
#   P2 (case-sensitive): PascalCase suffix tras lowercase
#       'placeBet', 'cancelGamble', 'userWager'
#       Rechaza: 'Better' (sin lowercase antes), 'PostBet' al inicio
#
# Prohibidos: bet, wager, gamble, casino, roulette, jackpot, bookmaker.
P1='(^|[^a-zA-Z0-9_])(bet|bets|betting|wager|wagers|wagering|gamble|gambling|gambler|casino|casinos|roulette|jackpot|bookmaker)([^a-z0-9_]|$)'
P2='[a-z](Bet|Bets|Betting|Wager|Wagers|Wagering|Gamble|Gambling|Gambler|Casino|Casinos|Roulette|Jackpot|Bookmaker)([^a-z0-9_]|$)'

# Filtrar líneas que documentan el anti-patrón (la propia constitution
# anti-casino habla de "casino" para EXCLUIRlo). Permitir si la línea
# tiene marcadores negativos.
SAFE_FILTER='NEVER|anti.?pattern|prohibido|prohibited|do not use|don.t use|@security|NO usar|forbidden'

HITS_P1=$(echo "$CONTENT" | grep -inE "$P1" | grep -ivE "$SAFE_FILTER" || true)
HITS_P2=$(echo "$CONTENT" | grep -nE "$P2"  | grep -ivE "$SAFE_FILTER" || true)
ALL_HITS="${HITS_P1}${HITS_P2}"

if [ -n "$ALL_HITS" ]; then
  PREVIEW=$(printf '%s' "$ALL_HITS" | head -3 | sed 's/"/\\"/g; s/\\/\\\\/g' | tr '\n' '|')
  hook_emit_deny "Casino terminology detectado en $FILE_PATH (CLAUDE.md: vocabulario de casino PROHIBIDO). Usa: duel, challenge, entry fee, prize pool, player. Líneas: $PREVIEW"
  exit 0
fi

exit 0
