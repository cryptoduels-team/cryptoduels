#!/usr/bin/env bash
# bash-pretool-guard.sh — Unified PreToolUse hook for Bash
# Combines: rtk-rewrite + dangerous-actions-blocker + dangerous-command-guard
# Running as ONE hook instead of THREE eliminates timeout from serial execution.
# Rules are loaded from guard-rules.json (single source of truth).

HOOK_NAME="$(basename "$0")"
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$HOOK_DIR/hook-errors.log"
# shellcheck source=lib/emit.sh
source "$HOOK_DIR/lib/emit.sh"
# FAIL-CLOSED trap: if the guard crashes (jq missing, corrupted JSON, regex
# error, log permission denied, etc.) BLOCK the command by default instead
# of silently allowing it. Without this, a broken hook = zero protection.
#
# Escape hatch for genuine recovery scenarios (e.g. debugging a hook bug
# while still needing to run commands): set CLAUDE_HOOK_BYPASS=1 in the
# shell. The bypass is logged so it never goes silently.
trap '
  ERR_LINE=$LINENO
  ERR_CMD="$BASH_COMMAND"
  ERR_MSG="[$(date +%Y-%m-%d %H:%M:%S)] $HOOK_NAME:$ERR_LINE crashed — $ERR_CMD"
  echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null
  if [ "${CLAUDE_HOOK_BYPASS:-0}" = "1" ]; then
    hook_emit_warning "[HOOK BYPASS] $HOOK_NAME failed at line $ERR_LINE but CLAUDE_HOOK_BYPASS=1 — allowing command. Reason: caller authorised. Logged to .claude/hooks/hook-errors.log."
    exit 0
  fi
  hook_emit_deny "FAIL-CLOSED: $HOOK_NAME crashed at line $ERR_LINE ($ERR_CMD). Command blocked for safety. Check .claude/hooks/hook-errors.log for details. To override for one shell: export CLAUDE_HOOK_BYPASS=1 then retry, then unset it."
  exit 0
' ERR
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
  exit 0
fi

# Parse command — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  CMD=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ -z "$CMD" ]; then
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
      hook_emit_warning "MERGE SIN REVIEW: No se detectaron commits de review (fix(review):) ni rama review/. Considera ejecutar /enterprise-review antes de merge para cambios significativos."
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
  # Process ALL block rules in a single jq call
  # NOTE: jq.exe on Windows (Git Bash) emits \r\n in text mode. The trailing \r
  # contaminates the last read field and breaks the emitted JSON output
  # ("Hook JSON output validation failed"). | tr -d '\r' is no-op on Linux/macOS
  # and a real strip on Windows.
  #
  # caseSensitive field (boolean, default false): when true, use `grep -E`
  # without `-i`. Necessary for rules where letter case is the ONLY signal
  # distinguishing dangerous from safe (e.g. `git branch -D` vs `git branch -d`).
  local block_rules
  block_rules=$(jq -r '.rules.block[]? | "\(.id // "")\t\(.pattern // "")\t\(.reason // "")\t\(.alternative // "")\t\(.caseSensitive // false)"' "$RULES_FILE" 2>/dev/null | tr -d '\r') || return 1

  while IFS=$'\t' read -r rule_id pattern reason alternative case_sensitive; do
    [ -z "$pattern" ] && continue
    local grep_flags='-qEi'
    if [ "$case_sensitive" = "true" ]; then
      grep_flags='-qE'
    fi
    if echo "$CMD" | grep $grep_flags "$pattern" 2>/dev/null || echo "$STRIPPED" | grep $grep_flags "$pattern" 2>/dev/null; then
      if [ "$rule_id" = "direct-push-main" ]; then
        hook_emit_deny "$(printf 'BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch')"
      else
        hook_emit_deny "BLOCKED: $reason. Alternative: $alternative"
      fi
      return 0
    fi
  done <<< "$block_rules"

  # Process ALL warn rules in a single jq call — same CRLF strip as block rules
  local warn_rules
  warn_rules=$(jq -r '.rules.warn[]? | "\(.id // "")\t\(.pattern // "")\t\(.reason // "")\t\(.alternative // "")\t\(.caseSensitive // false)"' "$RULES_FILE" 2>/dev/null | tr -d '\r') || return 0

  while IFS=$'\t' read -r rule_id pattern reason alternative case_sensitive; do
    [ -z "$pattern" ] && continue
    local grep_flags='-qEi'
    if [ "$case_sensitive" = "true" ]; then
      grep_flags='-qE'
    fi
    if echo "$CMD" | grep $grep_flags "$pattern" 2>/dev/null || echo "$STRIPPED" | grep $grep_flags "$pattern" 2>/dev/null; then
      hook_emit_warning "WARNING: $reason. Suggested: $alternative"
      return 0
    fi
  done <<< "$warn_rules"

  return 0  # jq path succeeded, no matches
}

check_rules_with_grep() {
  # Grep-based fallback: extract patterns from JSON without jq.
  # Field order in JSON for each rule: id, pattern, [caseSensitive], category,
  # reason, alternative. The check fires on `alternative` since it's always
  # last in each rule.
  local current_pattern=""
  local current_reason=""
  local current_alternative=""
  local current_case_sensitive="false"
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

    # Extract id — strip trailing \r (CRLF safety on Windows Git Bash)
    if echo "$line" | grep -q '"id"'; then
      current_id=$(echo "$line" | sed 's/.*"id"\s*:\s*"//; s/"\s*,\?\s*$//; s/\r$//')
      continue
    fi
    # Extract pattern — strip trailing \r
    if echo "$line" | grep -q '"pattern"'; then
      current_pattern=$(echo "$line" | sed 's/.*"pattern"\s*:\s*"//; s/"\s*,\?\s*$//; s/\r$//')
      continue
    fi
    # Extract caseSensitive — boolean, defaults to false if missing
    if echo "$line" | grep -q '"caseSensitive"'; then
      current_case_sensitive=$(echo "$line" | sed 's/.*"caseSensitive"\s*:\s*//; s/\s*,\?\s*$//; s/\r$//')
      continue
    fi
    # Extract reason — strip trailing \r
    if echo "$line" | grep -q '"reason"'; then
      current_reason=$(echo "$line" | sed 's/.*"reason"\s*:\s*"//; s/"\s*,\?\s*$//; s/\r$//')
      continue
    fi
    # Extract alternative — this is always last in each rule object; strip trailing \r
    if echo "$line" | grep -q '"alternative"'; then
      current_alternative=$(echo "$line" | sed 's/.*"alternative"\s*:\s*"//; s/"\s*,\?\s*$//; s/\r$//')

      # Now check the pattern
      if [ -n "$current_pattern" ] && [ -n "$rule_type" ]; then
        # Convert JSON-escaped backslashes to real backslashes for grep
        local grep_pattern
        grep_pattern=$(echo "$current_pattern" | sed 's/\\\\/\\/g')

        local grep_flags='-qEi'
        if [ "$current_case_sensitive" = "true" ]; then
          grep_flags='-qE'
        fi

        if echo "$CMD" | grep $grep_flags "$grep_pattern" 2>/dev/null || echo "$STRIPPED" | grep $grep_flags "$grep_pattern" 2>/dev/null; then
          if [ "$rule_type" = "block" ]; then
            if [ "$current_id" = "direct-push-main" ]; then
              hook_emit_deny "$(printf 'BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch')"
            else
              hook_emit_deny "BLOCKED: $current_reason. Alternative: $current_alternative"
            fi
            return 0
          else
            hook_emit_warning "WARNING: $current_reason. Suggested: $current_alternative"
            return 0
          fi
        fi
      fi

      current_pattern=""
      current_reason=""
      current_alternative=""
      current_case_sensitive="false"
      current_id=""
      continue
    fi
  done < "$RULES_FILE"
}

# Minimal hardcoded fallback — used only if guard-rules.json is unreadable
check_rules_hardcoded() {
  if echo "$CMD" | grep -qEi 'rm\s+-rf\s+(/|~|\.)(\s|$)'; then
    hook_emit_deny "BLOCKED: Destructive rm -rf on root/home/cwd"
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*--force.*\s+(main|master)'; then
    hook_emit_deny "BLOCKED: Force push to main/master"
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+push\s+.*(main|master)'; then
    hook_emit_deny "$(printf 'BLOCKED: Push directo a main — crear rama y PR con review.\n  1. git checkout -b fix/nombre && git push -u origin fix/nombre\n  2. gh pr create\n  3. /enterprise-review (recomendado para cambios significativos)\n  4. gh pr merge --squash --delete-branch')"
    return 0
  fi
  if echo "$STRIPPED" | grep -qEi 'git\s+reset\s+--hard'; then
    hook_emit_deny "BLOCKED: Hard reset — may lose work"
    return 0
  fi
  if echo "$CMD" | grep -qEi ':\(\)\s*\{'; then
    hook_emit_deny "BLOCKED: Fork bomb detected"
    return 0
  fi
  if echo "$CMD" | grep -qEi 'npm\s+publish'; then
    hook_emit_deny "BLOCKED: npm publish"
    return 0
  fi
}

# Try loading rules from JSON
RULES_RESULT=""
if [ -f "$RULES_FILE" ]; then
  if command -v jq &>/dev/null; then
    RULES_RESULT=$(check_rules_with_jq)
    jq_status=$?
    if [ $jq_status -ne 0 ]; then
      # jq available but failed to parse — try grep fallback
      RULES_RESULT=$(check_rules_with_grep)
    fi
  else
    # No jq — use grep-based parser
    RULES_RESULT=$(check_rules_with_grep)
  fi
else
  # guard-rules.json missing — use hardcoded critical rules
  RULES_RESULT=$(check_rules_hardcoded)
fi

# If rules produced output (block or warn), emit and exit
if [ -n "$RULES_RESULT" ]; then
  echo "$RULES_RESULT"
  exit 0
fi

# === BRANCH NAME VALIDATION ===

# Branch name validation on push
if echo "$CMD" | grep -q "git push"; then
  BRANCH=$(git branch --show-current 2>/dev/null)
  if [ -n "$BRANCH" ] && ! echo "$BRANCH" | grep -qE '^(feature|fix|refactor|chore|docs|review|release)/'; then
    hook_emit_deny "BLOCKED: Branch '$BRANCH' does not follow naming convention (feature/|fix/|refactor/|chore/|docs/|review/|release/)"
    exit 0
  fi
fi

# === RTK REWRITE ===

# Skip commands that don't produce useful output for compression
if echo "$CMD" | grep -qE '^(cd|export|source|echo|cat|mkdir|cp|mv|rm|chmod|pwd|which|ls|wc|head|tail|grep|find|curl|node|npx|pnpm|gh|taskkill|netstat|timeout|sleep)\b'; then
  exit 0
fi

# Skip git action commands (no useful output to compress)
if echo "$CMD" | grep -qE '^git (commit|push|rebase|reset|merge|cherry-pick|revert|tag|add|rm|mv|checkout|restore|stash|fetch|pull|clone|init|remote|submodule)'; then
  exit 0
fi

# Skip piped commands (rtk can't handle them well)
if echo "$CMD" | grep -q '|'; then
  exit 0
fi

# Check if rtk.exe exists
RTK_PATH="/c/Users/chris/bin/rtk.exe"
if [ ! -f "$RTK_PATH" ]; then
  exit 0
fi

# Rewrite: prepend rtk to supported commands via modern updatedInput
hook_emit_rewrite "$RTK_PATH $CMD"
