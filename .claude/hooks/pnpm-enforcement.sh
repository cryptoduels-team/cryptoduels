#!/usr/bin/env bash
# Block npm/yarn commands — pnpm only.
# Event: PreToolUse(Bash) | if: Bash(npm *) or Bash(yarn *)

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)

case "$COMMAND" in
  npm\ install*|npm\ add*|npm\ ci*|npm\ update*|npm\ remove*)
    echo '{"decision":"block","reason":"Use pnpm instead of npm. Project convention: pnpm only."}'
    exit 0
    ;;
  yarn\ install*|yarn\ add*|yarn\ remove*)
    echo '{"decision":"block","reason":"Use pnpm instead of yarn. Project convention: pnpm only."}'
    exit 0
    ;;
esac

exit 0
