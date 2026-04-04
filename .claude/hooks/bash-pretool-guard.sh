#!/usr/bin/env bash
# bash-pretool-guard.sh — Unified PreToolUse hook for Bash
# Combines: rtk-rewrite + dangerous-actions-blocker + dangerous-command-guard
# Running as ONE hook instead of THREE eliminates timeout from serial execution.
# Rules are loaded from guard-rules.json (single source of truth).

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed\"}" >&1; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse tool name — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ "$TOOL" != "Bash" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  CMD=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ -z "$CMD" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# === MERGE REVIEW GATE ===
# Warn (not block) when `gh pr merge` is used without prior review
if echo "$CMD" | grep -qEi 'gh\s+pr\s+merge'; then
  # Allow silently if --squash from a review branch
  BRANCH=$(git branch --show-current 2>/dev/null || echo "")
  if echo "$BRANCH" | grep -q '^review/'; then
    : # review branch — skip warning
  else
    # Check if there are review commits or review branch history
    HAS_REVIEW=0
    if git log --oneline -20 2>/dev/null | grep -qEi 'fix\(review\)|review/'; then
      HAS_REVIEW=1
    fi
    if [ "$HAS_REVIEW" -eq 0 ]; then
      echo '{"decision":"allow","systemMessage":"MERGE SIN REVIEW: No se detectaron commits de review (fix(review):) ni rama review/. Considera ejecutar /enterprise-review antes de merge para cambios significativos."}'
      exit 0
    fi
  fi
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
    pattern=$(jq -r ".rules.block[$i].pattern" "$RULES_FILE" 2>/dev/null)
    reason=$(jq -r ".rules.block[$i].reason" "$RULES_FILE" 2>/dev/null)
    alternative=$(jq -r ".rules.block[$i].alternative" "$RULES_FILE" 2>/dev/null)

    # Skip if jq returned empty/null
    [ -z "$pattern" ] || [ "$pattern" = "null" ] && { i=$((i + 1)); continue; }

    # Special handling for direct-push-main: improved message
    local rule_id
    rule_id=$(jq -r ".rules.block[$i].id" "$RULES_FILE" 2>/dev/null)

    # Check against both raw CMD and STRIPPED (for git commands)
    if echo "$CMD" | grep -qEi "$pattern" 2>/dev/null || echo "$STRIPPED" | grep -qEi "$pattern" 2>/dev/null; then
      if [ "$rule_id" = "direct-push-main" ]; then
        echo '{"decision":"block","reason":"BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch"}'
      else
        echo "{\"decision\":\"block\",\"reason\":\"BLOCKED: $reason. Alternative: $alternative\"}"
      fi
      return 0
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
    pattern=$(jq -r ".rules.warn[$i].pattern" "$RULES_FILE" 2>/dev/null)
    reason=$(jq -r ".rules.warn[$i].reason" "$RULES_FILE" 2>/dev/null)
    alternative=$(jq -r ".rules.warn[$i].alternative" "$RULES_FILE" 2>/dev/null)

    [ -z "$pattern" ] || [ "$pattern" = "null" ] && { i=$((i + 1)); continue; }

    if echo "$CMD" | grep -qEi "$pattern" 2>/dev/null || echo "$STRIPPED" | grep -qEi "$pattern" 2>/dev/null; then
      echo "{\"decision\":\"allow\",\"reason\":\"WARNING: $reason. Suggested: $alternative\"}"
      return 0
    fi
    i=$((i + 1))
  done

  return 0  # jq path succeeded, no matches
}

check_rules_with_grep() {
  # Grep-based fallback: extract patterns from JSON without jq
  local current_pattern=""
  local current_reason=""
  local current_alternative=""
  local rule_type=""
  local current_id=""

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

    # Extract id
    if echo "$line" | grep -q '"id"'; then
      current_id=$(echo "$line" | sed 's/.*"id"\s*:\s*"//; s/"\s*,\?\s*$//')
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
            if [ "$current_id" = "direct-push-main" ]; then
              echo '{"decision":"block","reason":"BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch"}'
            else
              echo "{\"decision\":\"block\",\"reason\":\"BLOCKED: $current_reason. Alternative: $current_alternative\"}"
            fi
            return 0
          else
            echo "{\"decision\":\"allow\",\"reason\":\"WARNING: $current_reason. Suggested: $current_alternative\"}"
            return 0
          fi
        fi
      fi

      current_pattern=""
      current_reason=""
      current_alternative=""
      current_id=""
      continue
    fi
  done < "$RULES_FILE"
}

# Minimal hardcoded fallback — used only if guard-rules.json is unreadable
check_rules_hardcoded() {
  if echo "$CMD" | grep -qEi 'rm\s+-rf\s+(/|~|\.)(\s|$)'; then
    echo '{"decision":"block","reason":"BLOCKED: Destructive rm -rf on root/home/cwd"}'
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*--force.*\s+(main|master)'; then
    echo '{"decision":"block","reason":"BLOCKED: Force push to main/master"}'
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*(main|master)'; then
    echo '{"decision":"block","reason":"BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch"}'
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+reset\s+--hard'; then
    echo '{"decision":"block","reason":"BLOCKED: Hard reset — may lose work"}'
    return 0
  fi
  if echo "$CMD" | grep -qEi ':\(\)\s*\{'; then
    echo '{"decision":"block","reason":"BLOCKED: Fork bomb detected"}'
    return 0
  fi
  if echo "$CMD" | grep -qEi 'npm\s+publish'; then
    echo '{"decision":"block","reason":"BLOCKED: npm publish"}'
    return 0
  fi
}

# Try loading rules from JSON
if [ -f "$RULES_FILE" ]; then
  if command -v jq &>/dev/null; then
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
if echo "$CMD" | grep -qE '^(cd|export|source|echo|cat|mkdir|cp|mv|rm|chmod|pwd|which|ls|wc|head|tail|grep|find|curl|node|npx|pnpm|gh|taskkill|netstat|timeout|sleep)\b'; then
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
if command -v jq &>/dev/null; then
  jq -n --arg cmd "$RTK_PATH $CMD" '{"decision":"allow","tool_input":{"command":$cmd}}'
else
  # Fallback without jq: manual JSON construction (escape quotes in CMD)
  ESCAPED_CMD=$(printf '%s' "$RTK_PATH $CMD" | sed 's/\\/\\\\/g; s/"/\\"/g')
  echo "{\"decision\":\"allow\",\"tool_input\":{\"command\":\"$ESCAPED_CMD\"}}"
fi
