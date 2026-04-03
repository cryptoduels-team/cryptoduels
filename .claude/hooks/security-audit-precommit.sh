#!/bin/bash
# Hook: Run pnpm audit before git commit
# Trigger: PreToolUse on Bash matching "git commit"

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)

# Only trigger on git commit commands
if echo "$COMMAND" | grep -qE "git commit"; then
  cd "$(git rev-parse --show-toplevel 2>/dev/null || echo .)" || exit 0
  if ! command -v pnpm &>/dev/null; then
    echo "WARNING: pnpm not found — skipping security audit."
    exit 0
  fi

  AUDIT_OUTPUT=$(pnpm audit --audit-level=moderate 2>&1)
  if [ $? -ne 0 ]; then
    SNIPPET=$(echo "$AUDIT_OUTPUT" | head -30 | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' ')
    echo "{\"decision\":\"block\",\"reason\":\"Security audit failed: ${SNIPPET}\"}"
    exit 0
  fi
fi

exit 0
