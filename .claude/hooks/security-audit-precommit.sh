#!/bin/bash
# Hook: Run pnpm audit before git commit
# Trigger: PreToolUse on Bash matching "git commit"

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | sed 's|\\|/|g' | grep -o '"command":"[^"]*"' | head -1 | sed 's/"command":"//;s/"//')

# Only trigger on git commit commands
if echo "$COMMAND" | grep -qE "git commit"; then
  cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)" || exit 0
  if ! pnpm audit --audit-level=high >/dev/null 2>&1; then
    echo "SECURITY AUDIT FAILED — vulnerabilities found."
    echo "Run 'pnpm security:audit' for details. Fix before committing."
    exit 1
  fi
fi

exit 0
