#!/bin/bash
# Hook: Run solhint when .sol files are edited
# Trigger: PostToolUse on Write|Edit matching contracts/**/*.sol

INPUT=$(cat)
# Normalize backslashes to forward slashes for Windows compatibility
FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null | sed 's|\\|/|g')

# Only trigger on .sol files in contracts/
if echo "$FILE_PATH" | grep -qiE "contracts/.*\.sol$"; then
  REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null || echo ".")
  RELATIVE_PATH="${FILE_PATH#$REPO_ROOT/contracts/}"
  cd "$REPO_ROOT/contracts" || exit 0
  # Run solhint once, capture output and exit code together
  OUTPUT=$(pnpm exec solhint "$RELATIVE_PATH" 2>&1)
  EXIT_CODE=$?
  if [ $EXIT_CODE -ne 0 ]; then
    echo "SOLHINT ERRORS in $RELATIVE_PATH:"
    echo "$OUTPUT"
    exit 1
  fi
fi

exit 0
