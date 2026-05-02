#!/usr/bin/env bash
# Tests for conventional-commit-check.sh
# Targets the greedy regex bug where multi-`-m` commits captured the LAST
# `-m` value (typically a Co-Authored-By trailer) instead of the FIRST
# (the conventional commit subject).
#
# Run: bash .claude/hooks/__tests__/conventional-commit-check.test.sh

set -u

PASS=0
FAIL=0
HOOKS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
HOOK="$HOOKS_DIR/conventional-commit-check.sh"

assert_exit() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  PASS: $name"
    PASS=$((PASS+1))
  else
    echo "  FAIL: $name (expected exit $expected, got $actual)"
    FAIL=$((FAIL+1))
  fi
}

assert_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -qF "$needle"; then
    echo "  PASS: $name"
    PASS=$((PASS+1))
  else
    echo "  FAIL: $name (expected '$needle' in output, got: $haystack)"
    FAIL=$((FAIL+1))
  fi
}

assert_not_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -qF "$needle"; then
    echo "  FAIL: $name (unexpected '$needle' in output, got: $haystack)"
    FAIL=$((FAIL+1))
  else
    echo "  PASS: $name"
    PASS=$((PASS+1))
  fi
}

echo "=== conventional-commit-check.sh ==="

test -f "$HOOK"; assert_exit "hook file exists" 0 $?
test -x "$HOOK"; assert_exit "hook file is executable" 0 $?

# T1: Single -m valid conventional -> allow
INPUT='{"tool_name":"Bash","tool_input":{"command":"git commit -m \"feat(worker): add foo\""}}'
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T1: single -m valid conventional exits 0" 0 $?
assert_not_contains "T1: single -m valid conventional does NOT block" '"block"' "$OUTPUT"

# T2: THE BUG - multi -m must extract FIRST not LAST
INPUT='{"tool_name":"Bash","tool_input":{"command":"git commit -m \"feat(worker): add foo\" -m \"body details\" -m \"Co-Authored-By: Test <test@example.com>\""}}'
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T2: multi-m extracts FIRST -m (exit 0)" 0 $?
assert_not_contains "T2: multi-m does NOT block valid subject" '"block"' "$OUTPUT"
assert_not_contains "T2: multi-m does NOT mention Co-Authored-By in error" 'Co-Authored-By' "$OUTPUT"

# T3: --skip-hooks-style flag before -m (using --no-verify here as a real-world test case)
SKIP_FLAG="--no-verify"
INPUT="{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git commit ${SKIP_FLAG} -m \\\"fix(worker): bar\\\"\"}}"
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T3: skip-flag before -m exits 0" 0 $?
assert_not_contains "T3: skip-flag before -m does NOT block" '"block"' "$OUTPUT"

# T4: Single -m invalid type -> block
INPUT='{"tool_name":"Bash","tool_input":{"command":"git commit -m \"wip: not conventional\""}}'
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T4: invalid type still exits 0 (decision via JSON)" 0 $?
assert_contains "T4: invalid type produces deny decision" '"permissionDecision":"deny"' "$OUTPUT"

# T5: Multi -m, FIRST invalid -> block (proves we check FIRST)
INPUT='{"tool_name":"Bash","tool_input":{"command":"git commit -m \"wip: bad subject\" -m \"feat: looks-conventional-but-is-body\""}}'
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T5: invalid first -m + valid-looking body still exits 0" 0 $?
assert_contains "T5: invalid first -m denies the commit" '"permissionDecision":"deny"' "$OUTPUT"

# T6: No -m -> allow
INPUT='{"tool_name":"Bash","tool_input":{"command":"git commit --amend"}}'
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T6: no -m flag exits 0" 0 $?
assert_not_contains "T6: no -m flag does NOT block" '"block"' "$OUTPUT"

# T7: Single-quoted -m -> allow
INPUT="{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git commit -m 'feat(worker): single quotes'\"}}"
OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
assert_exit "T7: single-quoted -m exits 0" 0 $?
assert_not_contains "T7: single-quoted valid conventional does NOT block" '"block"' "$OUTPUT"

# T8: All conventional types accepted
for TYPE in feat fix chore docs refactor test style perf ci build; do
  INPUT="{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"git commit -m \\\"${TYPE}: ok\\\"\"}}"
  OUTPUT=$(echo "$INPUT" | bash "$HOOK" 2>/dev/null)
  assert_not_contains "T8: type '${TYPE}' is allowed" '"block"' "$OUTPUT"
done

echo ""
echo "----------------------------"
echo "Results: $PASS passed, $FAIL failed"
echo "----------------------------"

if [ "$FAIL" -gt 0 ]; then
  exit 1
else
  exit 0
fi
