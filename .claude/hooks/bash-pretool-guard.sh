#!/usr/bin/env bash
# bash-pretool-guard.sh — Unified PreToolUse hook for Bash
# Combines: rtk-rewrite + dangerous-actions-blocker + dangerous-command-guard
# Running as ONE hook instead of THREE eliminates timeout from serial execution.
# Rules are loaded from guard-rules.json (single source of truth).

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

# === GUARD RULES FROM guard-rules.json ===

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULES_FILE="$SCRIPT_DIR/../guard-rules.json"

# Strip heredoc/commit message content to avoid false positives on git commands
STRIPPED=$(echo "$CMD" | sed 's/\$(cat <<.*EOF.*//g; s/git commit -m "[^"]*"//g; s/git commit -m '\''[^'\'']*'\''//g')

check_rules_with_jq() {
  # Check block rules
  local block_count
  block_count=$(jq '.rules.block | length' "$RULES_FILE" 2>/dev/null)
  if [ -z "$block_count" ] || [ "$block_count" = "null" ]; then
    return 1  # signal jq failed
  fi

  local i=0
  while [ "$i" -lt "$block_count" ]; do
    local pattern reason alternative
    pattern=$(jq -r ".rules.block[$i].pattern" "$RULES_FILE")
    reason=$(jq -r ".rules.block[$i].reason" "$RULES_FILE")
    alternative=$(jq -r ".rules.block[$i].alternative" "$RULES_FILE")

    # Check against both raw CMD and STRIPPED (for git commands)
    if echo "$CMD" | grep -qEi "$pattern" 2>/dev/null || echo "$STRIPPED" | grep -qEi "$pattern" 2>/dev/null; then
      echo "{\"decision\":\"block\",\"reason\":\"BLOCKED: $reason. Alternative: $alternative\"}"
      exit 0
    fi
    i=$((i + 1))
  done

  # Check warn rules
  local warn_count
  warn_count=$(jq '.rules.warn | length' "$RULES_FILE" 2>/dev/null)
  if [ -z "$warn_count" ] || [ "$warn_count" = "null" ]; then
    return 0  # no warn rules, but jq worked
  fi

  i=0
  while [ "$i" -lt "$warn_count" ]; do
    local pattern reason alternative
    pattern=$(jq -r ".rules.warn[$i].pattern" "$RULES_FILE")
    reason=$(jq -r ".rules.warn[$i].reason" "$RULES_FILE")
    alternative=$(jq -r ".rules.warn[$i].alternative" "$RULES_FILE")

    if echo "$CMD" | grep -qEi "$pattern" 2>/dev/null || echo "$STRIPPED" | grep -qEi "$pattern" 2>/dev/null; then
      echo "{\"decision\":\"allow\",\"reason\":\"WARNING: $reason. Suggested: $alternative\"}"
      exit 0
    fi
    i=$((i + 1))
  done

  return 0  # jq path succeeded, no matches
}

check_rules_with_grep() {
  # Grep-based fallback: extract patterns from JSON without jq
  # Block rules
  local in_block=0
  local in_warn=0
  local current_pattern=""
  local current_reason=""
  local current_alternative=""
  local rule_type=""

  while IFS= read -r line; do
    # Detect section
    if echo "$line" | grep -q '"block"'; then
      rule_type="block"
      continue
    fi
    if echo "$line" | grep -q '"warn"'; then
      rule_type="warn"
      continue
    fi

    # Extract pattern
    if echo "$line" | grep -q '"pattern"'; then
      current_pattern=$(echo "$line" | sed 's/.*"pattern"\s*:\s*"//; s/"\s*,\?\s*$//')
      continue
    fi
    # Extract reason
    if echo "$line" | grep -q '"reason"'; then
      current_reason=$(echo "$line" | sed 's/.*"reason"\s*:\s*"//; s/"\s*,\?\s*$//')
      continue
    fi
    # Extract alternative — this is always last in each rule object
    if echo "$line" | grep -q '"alternative"'; then
      current_alternative=$(echo "$line" | sed 's/.*"alternative"\s*:\s*"//; s/"\s*,\?\s*$//')

      # Now check the pattern
      if [ -n "$current_pattern" ] && [ -n "$rule_type" ]; then
        # Convert JSON-escaped backslashes to real backslashes for grep
        local grep_pattern
        grep_pattern=$(echo "$current_pattern" | sed 's/\\\\/\\/g')

        if echo "$CMD" | grep -qEi "$grep_pattern" 2>/dev/null || echo "$STRIPPED" | grep -qEi "$grep_pattern" 2>/dev/null; then
          if [ "$rule_type" = "block" ]; then
            echo "{\"decision\":\"block\",\"reason\":\"BLOCKED: $current_reason. Alternative: $current_alternative\"}"
            exit 0
          else
            echo "{\"decision\":\"allow\",\"reason\":\"WARNING: $current_reason. Suggested: $current_alternative\"}"
            exit 0
          fi
        fi
      fi

      current_pattern=""
      current_reason=""
      current_alternative=""
      continue
    fi
  done < "$RULES_FILE"
}

# Minimal hardcoded fallback — used only if guard-rules.json is unreadable
check_rules_hardcoded() {
  if echo "$CMD" | grep -qEi 'rm\s+-rf\s+(/|~|\.)(\s|$)'; then
    echo '{"decision":"block","reason":"BLOCKED: Destructive rm -rf on root/home/cwd"}'
    exit 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*--force.*\s+(main|master)'; then
    echo '{"decision":"block","reason":"BLOCKED: Force push to main/master"}'
    exit 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*(main|master)'; then
    echo '{"decision":"block","reason":"BLOCKED: Direct push to main/master"}'
    exit 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+reset\s+--hard'; then
    echo '{"decision":"block","reason":"BLOCKED: Hard reset — may lose work"}'
    exit 0
  fi
  if echo "$CMD" | grep -qEi ':\(\)\s*\{'; then
    echo '{"decision":"block","reason":"BLOCKED: Fork bomb detected"}'
    exit 0
  fi
  if echo "$CMD" | grep -qEi 'npm\s+publish'; then
    echo '{"decision":"block","reason":"BLOCKED: npm publish"}'
    exit 0
  fi
}

# Try loading rules from JSON
if [ -f "$RULES_FILE" ]; then
  if command -v jq >/dev/null 2>&1; then
    check_rules_with_jq
    jq_status=$?
    if [ $jq_status -ne 0 ]; then
      # jq available but failed to parse — try grep fallback
      check_rules_with_grep
    fi
  else
    # No jq — use grep-based parser
    check_rules_with_grep
  fi
else
  # guard-rules.json missing — use hardcoded critical rules
  check_rules_hardcoded
fi

# === BRANCH NAME VALIDATION ===

# Branch name validation on push
if echo "$CMD" | grep -q "git push"; then
  BRANCH=$(git branch --show-current 2>/dev/null)
  if [ -n "$BRANCH" ] && ! echo "$BRANCH" | grep -qE '^(feature|fix|refactor|chore|docs|review|release)/'; then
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
