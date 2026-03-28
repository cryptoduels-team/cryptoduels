#!/usr/bin/env bash
# Compile Solidity after edit to catch errors immediately.
# Event: PostToolUse(Write|Edit) | if: Edit(**/*.sol)

cd "$(git rev-parse --show-toplevel 2>/dev/null)/contracts" || exit 0

RESULT=$(npx hardhat compile 2>&1)
EXIT_CODE=$?

if [ $EXIT_CODE -ne 0 ]; then
  ESCAPED=$(echo "$RESULT" | tail -10 | sed ':a;N;$!ba;s/\n/\\n/g' | sed 's/"/\\"/g')
  echo "{\"systemMessage\": \"SOLIDITY COMPILE ERROR:\\n$ESCAPED\"}"
fi

exit 0
