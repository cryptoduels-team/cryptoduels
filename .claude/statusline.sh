#!/usr/bin/env bash
# CryptoDuels Claude Code Statusline
# Reads JSON from stdin, outputs formatted status line

read -r INPUT

# Parse JSON fields (basic parsing without jq)
get_field() {
  echo "$INPUT" | grep -o "\"$1\":[^,}]*" | head -1 | sed 's/.*://' | tr -d ' "'
}

MODEL=$(get_field "model" | sed 's/claude-//' | cut -c1-10)
DIR=$(get_field "cwd" | sed 's|.*/||')

# Git info
BRANCH=""
if [ -d .git ] || git rev-parse --git-dir > /dev/null 2>&1; then
  BRANCH=$(git branch --show-current 2>/dev/null)
  DIRTY=""
  git diff --quiet 2>/dev/null || DIRTY="*"
  BRANCH="${BRANCH}${DIRTY}"
fi

# Context usage
INPUT_TOKENS=$(get_field "inputTokens")
MAX_TOKENS=$(get_field "maxTokens")
if [ -n "$INPUT_TOKENS" ] && [ -n "$MAX_TOKENS" ] && [ "$MAX_TOKENS" -gt 0 ] 2>/dev/null; then
  PCT=$((INPUT_TOKENS * 100 / MAX_TOKENS))
  # Color based on percentage
  if [ "$PCT" -lt 50 ]; then
    CTX_COLOR="\033[32m"  # green
  elif [ "$PCT" -lt 80 ]; then
    CTX_COLOR="\033[33m"  # yellow
  else
    CTX_COLOR="\033[31m"  # red
  fi
  # Progress bar (8 chars)
  FILLED=$((PCT * 8 / 100))
  BAR=""
  for i in $(seq 1 8); do
    if [ "$i" -le "$FILLED" ]; then BAR="${BAR}="; else BAR="${BAR}."; fi
  done
  CTX="${CTX_COLOR}[${BAR}] ${PCT}%\033[0m"
else
  CTX="\033[90m[........] ?%\033[0m"
fi

# Output
printf "\033[35m%s\033[0m \033[33m%s\033[0m" "$MODEL" "$DIR"
[ -n "$BRANCH" ] && printf " \033[36m%s\033[0m" "$BRANCH"
printf " %b" "$CTX"
printf "\033[K"
