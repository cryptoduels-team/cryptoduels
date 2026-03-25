#!/usr/bin/env bash
# rtk-rewrite.sh — PreToolUse hook for Bash
# Guard: ensure jq is in PATH (Chocolatey on Windows)
export PATH="/c/ProgramData/chocolatey/bin:$PATH"
# Prepends rtk to supported commands for token compression

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

if [ "$TOOL" != "Bash" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty')
RTK="$HOME/bin/rtk.exe"

# Skip if rtk not installed
if [ ! -f "$RTK" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip if already using rtk
if echo "$CMD" | grep -q '^rtk '; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip complex commands (pipes, redirects, multiline, chained)
if echo "$CMD" | grep -qE '[|><]|&&|\|\||;'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip git commands that don't benefit from output compression
if echo "$CMD" | grep -qE '^git (commit|push|rebase|reset|merge|cherry-pick|revert|tag|add|rm|mv|checkout|restore|stash|fetch|pull|clone|init|remote|submodule)'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip commands that don't benefit from compression
if echo "$CMD" | grep -qE '^(cd |export |source |echo |cat |mkdir |cp |mv |rm |chmod |pwd|which |ls )'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Supported commands for RTK compression
SUPPORTED="^(git|npm|npx|pnpm|turbo|tsc|next|vitest|playwright|eslint|biome|gh|hardhat|forge) "

if echo "$CMD" | grep -qE "$SUPPORTED"; then
  # Rewrite command to use rtk
  ESCAPED_CMD=$(echo "$CMD" | sed 's/"/\\"/g')
  echo "{\"decision\":\"allow\",\"tool_input\":{\"command\":\"$RTK $ESCAPED_CMD\"}}"
else
  echo '{"decision":"allow"}'
fi
