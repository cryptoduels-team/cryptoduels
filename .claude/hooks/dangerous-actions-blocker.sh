#!/usr/bin/env bash
# dangerous-actions-blocker.sh — PreToolUse hook for Bash
# Guard: ensure jq is in PATH (Chocolatey on Windows)
export PATH="/c/ProgramData/chocolatey/bin:$PATH"
# Blocks destructive commands before execution

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

if [ "$TOOL" != "Bash" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

# Patterns to block
BLOCKED=""

if echo "$CMD" | grep -qEi 'rm\s+-rf\s+(/|~|\.)(\s|$)'; then
  BLOCKED="Destructive rm -rf on root/home/cwd"
elif echo "$CMD" | grep -qEi 'git\s+push\s+.*(-f|--force).*\s+(main|master)'; then
  BLOCKED="Force push to main/master"
elif echo "$CMD" | grep -qEi 'git\s+push\s+.*\s+(main|master).*(-f|--force)'; then
  BLOCKED="Force push to main/master"
elif echo "$CMD" | grep -qEi 'npm\s+publish'; then
  BLOCKED="npm publish — use CI/CD pipeline instead"
elif echo "$CMD" | grep -qEi ':\(\)\s*\{'; then
  BLOCKED="Fork bomb detected"
elif echo "$CMD" | grep -qEi 'DROP\s+(DATABASE|TABLE)'; then
  BLOCKED="DROP DATABASE/TABLE — destructive SQL"
elif echo "$CMD" | grep -qEi 'hardhat\s+deploy\s+--network\s+mainnet' && ! echo "$CMD" | grep -qEi '\-\-tags'; then
  BLOCKED="Mainnet deploy without --tags flag — too broad"
elif echo "$CMD" | grep -qEi '0x[0-9a-fA-F]{64}'; then
  BLOCKED="Hardcoded private key detected in command"
fi

if [ -n "$BLOCKED" ]; then
  echo "{\"decision\":\"block\",\"reason\":\"BLOCKED: $BLOCKED\"}"
else
  echo '{"decision":"allow"}'
fi
