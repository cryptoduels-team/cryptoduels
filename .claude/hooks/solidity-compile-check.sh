#!/usr/bin/env bash
# Compile Solidity after edit to catch errors immediately.
# Event: PostToolUse(Write|Edit) | if: Edit(**/*.sol)

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

cd "$(git rev-parse --show-toplevel 2>/dev/null)/contracts" || exit 0

if ! command -v npx &>/dev/null; then
  echo "{\"systemMessage\": \"[HOOK WARNING] $HOOK_NAME: npx not installed. Solidity compile check skipped.\"}"
  exit 0
fi

RESULT=$(npx hardhat compile 2>&1)
EXIT_CODE=$?

if [ $EXIT_CODE -ne 0 ]; then
  ESCAPED=$(echo "$RESULT" | tail -10 | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
  echo "{\"systemMessage\": \"SOLIDITY COMPILE ERROR:\\n$ESCAPED\"}"
fi
