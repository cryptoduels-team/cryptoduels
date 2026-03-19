#!/usr/bin/env bash
# typecheck-on-save.sh — PostToolUse hook for Write/Edit
# Runs type checking after file modifications

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

if [ "$TOOL" != "Write" ] && [ "$TOOL" != "Edit" ]; then
  exit 0
fi

FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')

if [ -z "$FILE" ]; then
  exit 0
fi

PROJECT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

# TypeScript files
if echo "$FILE" | grep -qEi '\.(ts|tsx)$'; then
  if command -v npx &>/dev/null; then
    ERRORS=$(cd "$PROJECT_DIR" && npx tsc --noEmit --pretty false 2>&1 | head -20)
    if [ $? -ne 0 ] && [ -n "$ERRORS" ]; then
      ERRORS_ESCAPED=$(echo "$ERRORS" | sed 's/"/\\"/g' | tr '\n' ' ')
      echo "{\"systemMessage\":\"TypeScript errors after edit: ${ERRORS_ESCAPED}\"}"
      exit 0
    fi
  fi
fi

# Solidity files
if echo "$FILE" | grep -qEi '\.sol$'; then
  if [ -f "$PROJECT_DIR/contracts/hardhat.config.ts" ] || [ -f "$PROJECT_DIR/contracts/hardhat.config.js" ]; then
    ERRORS=$(cd "$PROJECT_DIR/contracts" && npx hardhat compile 2>&1 | grep -i "error" | head -10)
    if [ -n "$ERRORS" ]; then
      ERRORS_ESCAPED=$(echo "$ERRORS" | sed 's/"/\\"/g' | tr '\n' ' ')
      echo "{\"systemMessage\":\"Solidity compile errors: ${ERRORS_ESCAPED}\"}"
      exit 0
    fi
  fi
fi

exit 0
