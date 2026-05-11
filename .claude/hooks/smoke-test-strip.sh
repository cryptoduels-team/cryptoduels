#!/usr/bin/env bash
# smoke-test-strip.sh — Tests for bash-pretool-guard.sh strip behavior.
#
# Run with: bash .claude/hooks/smoke-test-strip.sh
# Exits non-zero on any failure. Designed for fast iteration on the strip
# regex, not a production test suite.

set -u

GUARD=".claude/hooks/bash-pretool-guard.sh"
PASS=0
FAIL=0
FAILED_TESTS=()

# Run the guard with a Bash payload and capture both stdout and exit code.
run_guard() {
  local cmd="$1"
  local payload
  payload=$(jq -nc --arg c "$cmd" '{tool_name: "Bash", tool_input: {command: $c}}')
  echo "$payload" | bash "$GUARD" 2>&1
}

# Assert: payload should NOT produce a deny decision (i.e. silent allow).
assert_allow() {
  local name="$1"
  local cmd="$2"
  local out
  out=$(run_guard "$cmd")
  if echo "$out" | grep -q '"permissionDecision":"deny"'; then
    FAIL=$((FAIL + 1))
    FAILED_TESTS+=("ALLOW expected, DENY got: $name")
    echo "  FAIL: $name"
    echo "    cmd: $cmd"
    echo "    out: $out"
  else
    PASS=$((PASS + 1))
    echo "  PASS: $name"
  fi
}

# Assert: payload SHOULD produce a deny decision.
assert_deny() {
  local name="$1"
  local cmd="$2"
  local out
  out=$(run_guard "$cmd")
  if echo "$out" | grep -q '"permissionDecision":"deny"'; then
    PASS=$((PASS + 1))
    echo "  PASS: $name"
  else
    FAIL=$((FAIL + 1))
    FAILED_TESTS+=("DENY expected, ALLOW got: $name")
    echo "  FAIL: $name"
    echo "    cmd: $cmd"
    echo "    out: $out"
  fi
}

echo "=== smoke-test-strip ==="

# Group 1: real destructive commands MUST block (regression negative).
echo "--- Group 1: real destructives still blocked ---"
assert_deny "raw rm with -rf at root" "rm -rf /"
assert_deny "raw force push to main" "git push --force origin main"
assert_deny "raw branch capital D delete" "git branch -D feature/foo"

# Group 2: commit messages mentioning destructive literals MUST pass.
echo "--- Group 2: commit messages with literals (current bug) ---"
assert_allow "commit -m single line mentioning literal" 'git commit -m "chore: docs about how to do dangerous things"'
assert_allow "commit -F - heredoc mentioning literal in body" 'git commit -F - <<'"'"'EOF'"'"'
chore: docs

We documented git reset --hard as dangerous.
EOF'
assert_allow "commit --message with literal" 'git commit --message="explain why git reset --hard is bad"'
assert_allow "gh pr create --body mentioning literal" 'gh pr create --title "x" --body "PR explaining gh repo delete patterns"'

# Group 3: benign commands must pass.
echo "--- Group 3: benign commands pass ---"
assert_allow "git status" "git status"
assert_allow "gh pr view" "gh pr view 305"

# Group 4: override env var.
echo "--- Group 4: CLAUDE_ALLOW_NEXT_DESTRUCTIVE escape hatch ---"
# Without override → block.
assert_deny "destructive without override blocked" "git reset --hard HEAD~3"
# With override → should pass (we simulate the env var being set before invocation).
out_with_override=$(
  payload=$(jq -nc --arg c "git reset --hard HEAD~3" '{tool_name: "Bash", tool_input: {command: $c}}')
  echo "$payload" | CLAUDE_ALLOW_NEXT_DESTRUCTIVE=true bash "$GUARD" 2>&1
)
if echo "$out_with_override" | grep -q '"permissionDecision":"deny"'; then
  FAIL=$((FAIL + 1))
  FAILED_TESTS+=("CLAUDE_ALLOW_NEXT_DESTRUCTIVE=true should bypass guard rules")
  echo "  FAIL: CLAUDE_ALLOW_NEXT_DESTRUCTIVE bypass"
  echo "    out: $out_with_override"
else
  PASS=$((PASS + 1))
  echo "  PASS: CLAUDE_ALLOW_NEXT_DESTRUCTIVE bypass"
fi

echo "=== Result: $PASS passed, $FAIL failed ==="
if [ "$FAIL" -gt 0 ]; then
  echo "Failed tests:"
  for t in "${FAILED_TESTS[@]}"; do
    echo "  - $t"
  done
  exit 1
fi
