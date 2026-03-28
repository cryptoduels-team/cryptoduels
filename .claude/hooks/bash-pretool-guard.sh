#!/usr/bin/env bash
# bash-pretool-guard.sh — Unified PreToolUse hook for Bash
# Combines: rtk-rewrite + dangerous-actions-blocker + dangerous-command-guard
# Running as ONE hook instead of THREE eliminates timeout from serial execution.

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)

if [ "$TOOL" != "Bash" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)

if [ -z "$CMD" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# === DANGEROUS ACTIONS BLOCKER ===

if echo "$CMD" | grep -qEi 'rm\s+-rf\s+(/|~|\.)(\s|$)'; then
  echo '{"decision":"block","reason":"BLOCKED: Destructive rm -rf on root/home/cwd"}'
  exit 0
elif echo "$CMD" | grep -qEi 'git\s+push\s+.*(-f|--force).*\s+(main|master)'; then
  echo '{"decision":"block","reason":"BLOCKED: Force push to main/master"}'
  exit 0
elif echo "$CMD" | grep -qEi 'git\s+push\s+.*\s+(main|master).*(-f|--force)'; then
  echo '{"decision":"block","reason":"BLOCKED: Force push to main/master"}'
  exit 0
elif echo "$CMD" | grep -qEi 'npm\s+publish'; then
  echo '{"decision":"block","reason":"BLOCKED: npm publish"}'
  exit 0
elif echo "$CMD" | grep -qEi ':\(\)\s*\{'; then
  echo '{"decision":"block","reason":"BLOCKED: Fork bomb detected"}'
  exit 0
elif echo "$CMD" | grep -qEi 'DROP\s+(DATABASE|TABLE)'; then
  echo '{"decision":"block","reason":"BLOCKED: DROP DATABASE/TABLE"}'
  exit 0
elif echo "$CMD" | grep -qEi 'hardhat\s+deploy\s+--network\s+mainnet' && ! echo "$CMD" | grep -qEi '\-\-tags'; then
  echo '{"decision":"block","reason":"BLOCKED: Mainnet deploy without --tags"}'
  exit 0
elif echo "$CMD" | grep -qEi '0x[0-9a-fA-F]{64}'; then
  echo '{"decision":"block","reason":"BLOCKED: Hardcoded private key in command"}'
  exit 0
fi

# === DANGEROUS COMMAND GUARD (advanced patterns) ===

# Strip heredoc/commit message content to avoid false positives
STRIPPED=$(echo "$CMD" | sed 's/\$(cat <<.*EOF.*//g; s/git commit -m "[^"]*"//g; s/git commit -m '\''[^'\'']*'\''//g')

if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*--force' && ! echo "$STRIPPED" | grep -qEi 'force-with-lease'; then
  echo '{"decision":"block","reason":"BLOCKED: Force push — use --force-with-lease"}'
  exit 0
elif echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*(main|master)'; then
  echo '{"decision":"block","reason":"BLOCKED: Direct push to main/master"}'
  exit 0
elif echo "$STRIPPED" | grep -qEi 'git\s+reset\s+--hard'; then
  echo '{"decision":"block","reason":"BLOCKED: Hard reset — may lose work"}'
  exit 0
elif echo "$STRIPPED" | grep -qEi 'git\s+clean\s+-[a-z]*f'; then
  echo '{"decision":"block","reason":"BLOCKED: git clean -f — may delete files"}'
  exit 0
elif echo "$STRIPPED" | grep -qEi 'git\s+branch\s+-D'; then
  echo '{"decision":"block","reason":"BLOCKED: Force branch delete"}'
  exit 0
fi

# === BRANCH NAME VALIDATION ===

# Branch name validation on push
if echo "$CMD" | grep -q "git push"; then
  BRANCH=$(git branch --show-current 2>/dev/null)
  if [ -n "$BRANCH" ] && ! echo "$BRANCH" | grep -qP '^(feature|fix|refactor|chore|docs|review|release)/'; then
    echo '{"decision":"block","reason":"BLOCKED: Branch '"'"''"$BRANCH"''"'"' does not follow naming convention (feature/|fix/|refactor/|chore/|docs/|review/|release/)"}'
    exit 0
  fi
fi

# === RTK REWRITE ===

# Skip commands that don't produce useful output for compression
if echo "$CMD" | grep -qE '^(cd|export|source|echo|cat|mkdir|cp|mv|rm|chmod|pwd|which|ls|wc|head|tail|grep|find|curl|node|npx|pnpm|taskkill|netstat|timeout|sleep)\b'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip git action commands (no useful output to compress)
if echo "$CMD" | grep -qE '^git (commit|push|rebase|reset|merge|cherry-pick|revert|tag|add|rm|mv|checkout|restore|stash|fetch|pull|clone|init|remote|submodule)'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Skip piped commands (rtk can't handle them well)
if echo "$CMD" | grep -q '|'; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Check if rtk.exe exists
RTK_PATH="/c/Users/chris/bin/rtk.exe"
if [ ! -f "$RTK_PATH" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Rewrite: prepend rtk to supported commands
jq -n --arg cmd "$RTK_PATH $CMD" '{"decision":"allow","tool_input":{"command":$cmd}}'
