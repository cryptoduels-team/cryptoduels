#!/bin/bash
# Hook: Run solhint when .sol files are edited
# Trigger: PostToolUse on Write|Edit matching contracts/**/*.sol

INPUT=$(cat)
# Normalize backslashes to forward slashes for Windows compatibility
FILE_PATH=$(echo "$INPUT" | sed 's|\\\\|/|g; s|\\|/|g' | grep -oE '"file_path":"[^"]*"' | head -1 | sed 's/"file_path":"//;s/"//')

# Only trigger on .sol files in contracts/
if echo "$FILE_PATH" | grep -qiE "contracts/.*\.sol$"; then
  cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)/contracts" || exit 0
  # Use exit code of solhint instead of grepping output
  if ! npx solhint "$FILE_PATH" --max-warnings 0 >/dev/null 2>&1; then
    echo "SOLHINT ERRORS in $FILE_PATH:"
    npx solhint "$FILE_PATH" 2>&1
    exit 1
  fi
fi

exit 0
