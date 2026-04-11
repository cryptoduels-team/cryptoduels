#!/usr/bin/env bash
# Hook tests — TDD RED phase
# All tests MUST FAIL because the hooks don't exist yet.
# Run: bash .claude/hooks/__tests__/hooks.test.sh

set -u

PASS=0
FAIL=0
HOOKS_DIR="$(cd "$(dirname "$0")/.." && pwd)"

assert_exit() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  PASS: $name"
    ((PASS++))
  else
    echo "  FAIL: $name (expected exit $expected, got $actual)"
    ((FAIL++))
  fi
}

assert_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "  PASS: $name"
    ((PASS++))
  else
    echo "  FAIL: $name (expected '$needle' in output)"
    ((FAIL++))
  fi
}

assert_not_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "  FAIL: $name (unexpected '$needle' in output)"
    ((FAIL++))
  else
    echo "  PASS: $name"
    ((PASS++))
  fi
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "=== Hook 1: biome-lint-precommit.sh ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

HOOK1="$HOOKS_DIR/biome-lint-precommit.sh"

# Test 1: hook file exists
test -f "$HOOK1"
assert_exit "hook file exists" 0 $?

# Test 2: hook file is executable
test -x "$HOOK1"
assert_exit "hook file is executable" 0 $?

# Test 3: non-commit command → exit 0 (skip, no output)
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls -la"}}' | bash "$HOOK1" 2>/dev/null)
assert_exit "non-commit command skips (exit 0)" 0 $?
assert_not_contains "non-commit command produces no decision" "block" "$OUTPUT"

# Test 4: commit command doesn't crash
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m \"test\""}}' | bash "$HOOK1" 2>/dev/null)
assert_exit "commit command doesn't crash" 0 $?

# Test 5: commit with --amend also triggers
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git commit --amend"}}' | bash "$HOOK1" 2>/dev/null)
assert_exit "commit --amend doesn't crash" 0 $?

# Test 6: output is valid JSON (if any output)
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m \"feat: test\""}}' | bash "$HOOK1" 2>/dev/null)
if [ -n "$OUTPUT" ]; then
  echo "$OUTPUT" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null
  assert_exit "output is valid JSON" 0 $?
else
  echo "  PASS: output is valid JSON (empty = allow)"
  ((PASS++))
fi

# Test 7: non-git-commit bash command with "commit" in string doesn't trigger
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"echo commit message here"}}' | bash "$HOOK1" 2>/dev/null)
assert_exit "echo with commit word skips" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 2: enforce-skills-reminder.sh ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

HOOK2="$HOOKS_DIR/enforce-skills-reminder.sh"

# Test 8: hook file exists
test -f "$HOOK2"
assert_exit "hook file exists" 0 $?

# Test 9: hook file is executable
test -x "$HOOK2"
assert_exit "hook file is executable" 0 $?

# Test 10: non-code file → silent exit 0
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.md"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "non-code file exits 0" 0 $?
assert_not_contains "no reminder for .md" "enforce-skills" "$OUTPUT"

# Test 11: .json file → silent exit 0
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"/path/to/package.json"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "json file exits 0" 0 $?
assert_not_contains "no reminder for .json" "enforce-skills" "$OUTPUT"

# Test 12: .ts file without marker → shows reminder (first edit in session)
# Clean any existing marker first
rm -f /tmp/claude-enforce-skills-* 2>/dev/null
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.ts"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "ts file exits 0 (never blocks)" 0 $?
assert_contains "ts file shows reminder" "enforce-skills" "$OUTPUT"

# Test 13: second .ts edit after marker → silent (already reminded)
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/other.tsx"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "second edit exits 0" 0 $?
assert_not_contains "no repeat reminder" "enforce-skills" "$OUTPUT"

# Test 14: .sol file without marker → shows reminder
rm -f /tmp/claude-enforce-skills-* 2>/dev/null
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"/contracts/src/Vault.sol"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "sol file exits 0 (never blocks)" 0 $?
assert_contains "sol file shows reminder" "enforce-skills" "$OUTPUT"

# Test 15: .tsx file → also triggers
rm -f /tmp/claude-enforce-skills-* 2>/dev/null
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/apps/web/src/duels/DuelCard.tsx"}}' | bash "$HOOK2" 2>/dev/null)
assert_exit "tsx file exits 0" 0 $?
assert_contains "tsx file shows reminder" "enforce-skills" "$OUTPUT"

# Test 16: output is valid JSON when reminder is shown
rm -f /tmp/claude-enforce-skills-* 2>/dev/null
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.ts"}}' | bash "$HOOK2" 2>/dev/null)
if [ -n "$OUTPUT" ]; then
  echo "$OUTPUT" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null
  assert_exit "reminder output is valid JSON" 0 $?
else
  echo "  FAIL: reminder output is valid JSON (expected output, got empty)"
  ((FAIL++))
fi

# Test 17: never blocks (decision is never "block")
rm -f /tmp/claude-enforce-skills-* 2>/dev/null
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.ts"}}' | bash "$HOOK2" 2>/dev/null)
assert_not_contains "never blocks edits" '"block"' "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Summary
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Results: $PASS passed, $FAIL failed"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ "$FAIL" -gt 0 ]; then
  exit 1
else
  exit 0
fi
