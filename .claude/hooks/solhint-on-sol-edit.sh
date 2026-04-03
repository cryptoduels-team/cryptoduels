#!/bin/bash
# Hook: Run solhint when .sol files are edited
# Trigger: PostToolUse on Write|Edit matching contracts/**/*.sol

INPUT=$(cat)
# Normalize backslashes to forward slashes for Windows compatibility
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null | sed 's|\\|/|g')

# Only trigger on .sol files in contracts/
if echo "$FILE_PATH" | grep -qiE "contracts/.*\.sol$"; then
  REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null || echo ".")

  # Strip to get path relative to contracts/ dir, handling both absolute and relative inputs
  # Absolute: Z:/DEV/cryptoduels/contracts/contracts/Vault.sol → contracts/Vault.sol
  # Relative: contracts/contracts/Vault.sol → contracts/Vault.sol
  RELATIVE_PATH="${FILE_PATH#$REPO_ROOT/}"  # strip repo root if absolute
  RELATIVE_PATH="${RELATIVE_PATH#contracts/}"  # strip first contracts/ prefix

  cd "$REPO_ROOT/contracts" || exit 0

  # Verify file exists before linting
  if [ ! -f "$RELATIVE_PATH" ]; then
    echo "WARNING: solhint target not found: $RELATIVE_PATH (from $FILE_PATH)"
    exit 0
  fi

  # Run solhint once, capture output and exit code together
  OUTPUT=$(npx solhint "$RELATIVE_PATH" 2>&1)
  EXIT_CODE=$?
  if [ $EXIT_CODE -ne 0 ]; then
    SNIPPET=$(printf '%s' "$OUTPUT" | head -20 | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')
    echo "{\"systemMessage\":\"Solhint errors in ${RELATIVE_PATH}: ${SNIPPET}\"}"
    exit 0
  fi
fi

exit 0
