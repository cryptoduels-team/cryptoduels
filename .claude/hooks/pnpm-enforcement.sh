#!/usr/bin/env bash
# Block npm/yarn commands — pnpm only.
# Event: PreToolUse(Bash) | if: Bash(npm *) or Bash(yarn *)

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | grep -oP '"command"\s*:\s*"([^"]+)"' | head -1 | sed 's/.*"command"\s*:\s*"//;s/"$//')

case "$COMMAND" in
  npm\ install*|npm\ add*|npm\ ci*|npm\ update*|npm\ remove*)
    echo "BLOCKED: Use pnpm instead of npm. Project convention: pnpm only."
    exit 2
    ;;
  yarn\ install*|yarn\ add*|yarn\ remove*)
    echo "BLOCKED: Use pnpm instead of yarn. Project convention: pnpm only."
    exit 2
    ;;
esac

exit 0
