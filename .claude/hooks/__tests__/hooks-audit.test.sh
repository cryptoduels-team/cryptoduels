#!/usr/bin/env bash
# Hook audit tests — TDD validation of all 22 existing hooks
# Run: bash .claude/hooks/__tests__/hooks-audit.test.sh
# Skips: biome-lint-precommit.sh, enforce-skills-reminder.sh (already tested in hooks.test.sh)
#        hook-errors.log (not a hook)

set -u

PASS=0
FAIL=0
SKIP=0
HOOKS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="$(cd "$HOOKS_DIR/../.." && pwd)"

# ─── Assert helpers ───────────────────────────────────────────
assert_exit() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "  PASS: $name"; ((PASS++))
  else
    echo "  FAIL: $name (expected exit $expected, got $actual)"; ((FAIL++))
  fi
}

assert_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "  PASS: $name"; ((PASS++))
  else
    echo "  FAIL: $name (expected '$needle' in output)"; ((FAIL++))
  fi
}

assert_not_contains() {
  local name="$1" needle="$2" haystack="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "  FAIL: $name (unexpected '$needle' in output)"; ((FAIL++))
  else
    echo "  PASS: $name"; ((PASS++))
  fi
}

assert_valid_json() {
  local name="$1" output="$2"
  if [ -z "$output" ]; then
    echo "  PASS: $name (empty output = valid)"; ((PASS++))
    return
  fi
  # Try python3 first, then node
  if command -v python3 &>/dev/null; then
    echo "$output" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null
  elif command -v node &>/dev/null; then
    echo "$output" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{JSON.parse(d)})" 2>/dev/null
  else
    echo "  SKIP: $name (no JSON validator available)"; ((SKIP++)); return
  fi
  if [ $? -eq 0 ]; then
    echo "  PASS: $name"; ((PASS++))
  else
    echo "  FAIL: $name (invalid JSON: $output)"; ((FAIL++))
  fi
}

assert_no_crash() {
  local name="$1" hook="$2" input="$3"
  local output stderr_file="/tmp/hook-audit-stderr-$$"
  output=$(echo "$input" | bash "$hook" 2>"$stderr_file")
  local exit_code=$?
  local stderr=$(cat "$stderr_file" 2>/dev/null)
  rm -f "$stderr_file"
  # Exit 0 or 1 are acceptable; segfault (139) or signal death are not
  if [ $exit_code -lt 128 ]; then
    echo "  PASS: $name (exit $exit_code)"; ((PASS++))
  else
    echo "  FAIL: $name (crashed with exit $exit_code, stderr: $stderr)"; ((FAIL++))
  fi
}

assert_no_crash_mjs() {
  local name="$1" hook="$2" input="$3"
  local output stderr_file="/tmp/hook-audit-stderr-$$"
  output=$(echo "$input" | node "$hook" 2>"$stderr_file")
  local exit_code=$?
  local stderr=$(cat "$stderr_file" 2>/dev/null)
  rm -f "$stderr_file"
  if [ $exit_code -lt 128 ]; then
    echo "  PASS: $name (exit $exit_code)"; ((PASS++))
  else
    echo "  FAIL: $name (crashed with exit $exit_code)"; ((FAIL++))
  fi
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "=== Hook 1/22: agentation-check.sh (UserPromptSubmit) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/agentation-check.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

# No server running → should exit 0 silently (curl fails → exit 0)
OUTPUT=$(echo '' | bash "$HOOK" 2>/dev/null)
assert_exit "no server → silent exit 0" 0 $?
assert_valid_json "no server → valid JSON or empty" "$OUTPUT"

# Empty input doesn't crash
assert_no_crash "empty input no crash" "$HOOK" ""

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 2/22: auto-test-runner.sh (PostToolUse) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/auto-test-runner.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{}}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# Test file → skip (doesn't try to run test on a test file)
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/some/file.test.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "test file → skip" 0 $?

# .d.ts → skip
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/some/types.d.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit ".d.ts → skip" 0 $?

# Non-existent test file → exit 0 (no test to run)
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/nonexistent/file.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-existent test file → exit 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 3/22: bash-pretool-guard.sh (PreToolUse[Bash]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/bash-pretool-guard.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "not json at all"

# Non-Bash tool → silent allow (modern schema: empty stdout = implicit allow)
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"x.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "non-Bash tool → no deny" '"deny"' "$OUTPUT"

# Safe command → silent allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls -la"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "safe command → no deny" '"deny"' "$OUTPUT"

# rm -rf / → modern deny
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf / "}}' | bash "$HOOK" 2>/dev/null)
assert_contains "rm -rf / → deny" '"permissionDecision":"deny"' "$OUTPUT"

# git push main → modern deny
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git push origin main"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "git push main → deny" '"permissionDecision":"deny"' "$OUTPUT"

# git reset --hard → modern deny
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git reset --hard"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "git reset --hard → deny" '"permissionDecision":"deny"' "$OUTPUT"

# fork bomb → modern deny
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":":() { :|:& }; :"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "fork bomb → deny" '"permissionDecision":"deny"' "$OUTPUT"

# Empty command → silent allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":""}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "empty command → no deny" '"deny"' "$OUTPUT"

# git push on non-main branch (requires real git) — test valid JSON output
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git push origin feature/test"}}' | bash "$HOOK" 2>/dev/null)
assert_valid_json "git push feature → valid JSON" "$OUTPUT"

# Case-sensitive `git branch -D` enforcement (caseSensitive: true rule)
# Regression test: prior to fix, grep -i flag matched both -d and -D, blocking
# the safe lowercase variant. Now -D blocks, -d allowed.
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git branch -D some-stale-branch"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "git branch -D (uppercase) → deny" '"permissionDecision":"deny"' "$OUTPUT"

OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git branch -d some-merged-branch"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "git branch -d (lowercase) → no deny" '"permissionDecision":"deny"' "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 4/22: biome-format.sh (PostToolUse[Write|Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/biome-format.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# Non-supported extension → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"/path/to/file.py"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-supported ext → exit 0" 0 $?

# .ts file → attempts biome (may fail if file doesn't exist, but shouldn't crash)
assert_no_crash ".ts file no crash" "$HOOK" '{"tool_input":{"file_path":"/nonexistent/file.ts"}}'

# null file_path → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"null"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "null string file_path → exit 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 5/22: convention-reminder.sh (PostToolUse[Write|Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/convention-reminder.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# contracts path → shows reminder (if convention file exists)
OUTPUT=$(echo '{"tool_input":{"file_path":"/project/contracts/src/Vault.sol"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "contracts path → exit 0" 0 $?
if [ -f "$HOOKS_DIR/../conventions/contracts.md" ]; then
  assert_contains "contracts path → has systemMessage" "systemMessage" "$OUTPUT"
  assert_valid_json "contracts reminder → valid JSON" "$OUTPUT"
fi

# apps/web path → shows web reminder
OUTPUT=$(echo '{"tool_input":{"file_path":"/project/apps/web/src/page.tsx"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "web path → exit 0" 0 $?

# random path → no reminder
OUTPUT=$(echo '{"tool_input":{"file_path":"/random/path/file.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "random path → exit 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 6/22: conventional-commit-check.sh (PreToolUse[Bash]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/conventional-commit-check.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "garbage"

# Valid conventional commit → exit 0 (no block)
OUTPUT=$(echo '{"tool_input":{"command":"git commit -m \"feat(contracts): add vault\""}}'  | bash "$HOOK" 2>/dev/null)
assert_exit "valid commit → exit 0" 0 $?
assert_not_contains "valid commit → no block" '"block"' "$OUTPUT"

# Invalid commit → modern deny
OUTPUT=$(echo '{"tool_input":{"command":"git commit -m \"added stuff\""}}'  | bash "$HOOK" 2>/dev/null)
assert_contains "invalid commit → deny" '"permissionDecision":"deny"' "$OUTPUT"

# No -m flag (amend/heredoc) → allow (exit 0)
OUTPUT=$(echo '{"tool_input":{"command":"git commit --amend"}}'  | bash "$HOOK" 2>/dev/null)
assert_exit "amend without -m → exit 0" 0 $?

# Breaking change with ! → allow
OUTPUT=$(echo '{"tool_input":{"command":"git commit -m \"feat(contracts)!: breaking change\""}}'  | bash "$HOOK" 2>/dev/null)
assert_not_contains "breaking change → no block" '"block"' "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 7/22: dependency-watch.mjs (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/dependency-watch.mjs"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash_mjs "empty input no crash" "$HOOK" ""
assert_no_crash_mjs "malformed JSON no crash" "$HOOK" "not json"

# Non-package.json → empty JSON
OUTPUT=$(echo '{"tool_input":{"file_path":"/path/to/file.ts"}}' | node "$HOOK" 2>/dev/null)
assert_exit "non-package.json → exit 0" 0 $?
assert_valid_json "non-package.json → valid JSON" "$OUTPUT"

# Real package.json path
OUTPUT=$(echo "{\"tool_input\":{\"file_path\":\"$PROJECT_DIR/apps/web/package.json\"}}" | node "$HOOK" 2>/dev/null)
assert_exit "real package.json → exit 0" 0 $?
assert_contains "real package.json → DEPENDENCY WATCH" "DEPENDENCY WATCH" "$OUTPUT"
assert_valid_json "real package.json → valid JSON" "$OUTPUT"

# Non-existent package.json → still valid (just no dep info)
OUTPUT=$(echo '{"tool_input":{"file_path":"/nonexistent/package.json"}}' | node "$HOOK" 2>/dev/null)
assert_exit "non-existent package.json → exit 0" 0 $?
assert_valid_json "non-existent package.json → valid JSON" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 8/22: evidence-guard.mjs (PostToolUse) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/evidence-guard.mjs"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash_mjs "empty input no crash" "$HOOK" ""
assert_no_crash_mjs "malformed JSON no crash" "$HOOK" "not json"

# Non-test command → empty JSON
OUTPUT=$(echo '{"tool_input":{"command":"ls -la"}}' | node "$HOOK" 2>/dev/null)
assert_exit "non-test command → exit 0" 0 $?

# Test command → records evidence
OUTPUT=$(echo '{"tool_input":{"command":"npx vitest run"},"tool_output":{"stdout":"all passed","exit_code":0}}' | node "$HOOK" 2>/dev/null)
assert_exit "vitest command → exit 0" 0 $?
assert_contains "vitest → Evidence Guard" "Evidence Guard" "$OUTPUT"
assert_valid_json "vitest → valid JSON" "$OUTPUT"

# Hardhat test command
OUTPUT=$(echo '{"tool_input":{"command":"npx hardhat test"},"tool_output":{"stdout":"1 passing","exit_code":0}}' | node "$HOOK" 2>/dev/null)
assert_contains "hardhat test → Evidence Guard" "Evidence Guard" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 9/22: file-guard.sh (PreToolUse[Read|Write|Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/file-guard.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "not json"

# Non Read/Write/Edit tool → silent allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "non R/W/E tool → no deny" '"deny"' "$OUTPUT"

# Read a normal file → silent allow
OUTPUT=$(echo '{"tool_name":"Read","tool_input":{"file_path":"'"$PROJECT_DIR"'/package.json"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "normal file → no deny" '"deny"' "$OUTPUT"

# Read .env file → modern deny (if .agentignore has .env)
OUTPUT=$(echo '{"tool_name":"Read","tool_input":{"file_path":"'"$PROJECT_DIR"'/.env"}}' | bash "$HOOK" 2>/dev/null)
assert_contains ".env → deny" '"permissionDecision":"deny"' "$OUTPUT"

# Read .env.local → modern deny
OUTPUT=$(echo '{"tool_name":"Read","tool_input":{"file_path":"'"$PROJECT_DIR"'/.env.local"}}' | bash "$HOOK" 2>/dev/null)
assert_contains ".env.local → deny" '"permissionDecision":"deny"' "$OUTPUT"

# No file_path → silent allow
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "no file_path → no deny" '"deny"' "$OUTPUT"

# Write to node_modules → modern deny
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"'"$PROJECT_DIR"'/node_modules/foo/index.js"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "node_modules → deny" '"permissionDecision":"deny"' "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 10/22: file-size-guard.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/file-size-guard.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# Non-existent file → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"/nonexistent.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-existent → exit 0" 0 $?

# Small file → no warning
# Use a real small file from the project
SMALL_FILE=$(find "$PROJECT_DIR/contracts" -name "*.sol" -size -50k 2>/dev/null | head -1)
if [ -n "$SMALL_FILE" ]; then
  OUTPUT=$(echo "{\"tool_input\":{\"file_path\":\"$SMALL_FILE\"}}" | bash "$HOOK" 2>/dev/null)
  assert_exit "small .sol → exit 0" 0 $?
fi

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 11/22: hex-literal-detector.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/hex-literal-detector.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# Non-existent file → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"/nonexistent.tsx"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-existent → exit 0" 0 $?

# Test file → skip
OUTPUT=$(echo '{"tool_input":{"file_path":"/some/file.test.tsx"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "test file → skip" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 12/22: identity-reinjection.sh (Notification[compact]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/identity-reinjection.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# Should produce systemMessage if agent-identity.txt exists
OUTPUT=$(bash "$HOOK" 2>/dev/null)
if [ -f "$PROJECT_DIR/.claude/agent-identity.txt" ]; then
  assert_contains "has identity → systemMessage" "systemMessage" "$OUTPUT"
  assert_valid_json "identity → valid JSON" "$OUTPUT"
else
  assert_exit "no identity file → exit 0" 0 $?
fi

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 13/22: notify-stop.sh (Stop) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/notify-stop.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

# Should exit 0 (may fail on non-Windows but shouldn't crash)
bash "$HOOK" 2>/dev/null
assert_exit "exits 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 14/22: output-secrets-scanner.sh (PostToolUse) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/output-secrets-scanner.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "not json"

# Non-Bash tool → exit 0 silently
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-Bash → exit 0" 0 $?

# Clean output → no warning
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"},"tool_output":{"stdout":"file1.ts file2.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "clean output → exit 0" 0 $?
assert_not_contains "clean output → no secrets warning" "SECRETS" "$OUTPUT"

# Output with private key pattern → warning
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"cat .env"},"tool_output":{"stdout":"0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "private key → SECRETS warning" "SECRETS" "$OUTPUT"
assert_valid_json "secrets warning → valid JSON" "$OUTPUT"

# Output with OpenAI key
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"env"},"tool_output":{"stdout":"OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz123456789012345678"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "OpenAI key → SECRETS warning" "SECRETS" "$OUTPUT"

# Output with GitHub token
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"env"},"tool_output":{"stdout":"TOKEN=ghp_abcdefghijklmnopqrstuvwxyz1234567890"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "GitHub token → SECRETS warning" "SECRETS" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 15/22: pnpm-enforcement.sh (PreToolUse[Bash]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/pnpm-enforcement.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "garbage"

# npm install → modern deny
OUTPUT=$(echo '{"tool_input":{"command":"npm install lodash"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "npm install → deny" '"permissionDecision":"deny"' "$OUTPUT"

# npm add → modern deny
OUTPUT=$(echo '{"tool_input":{"command":"npm add axios"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "npm add → deny" '"permissionDecision":"deny"' "$OUTPUT"

# yarn add → modern deny
OUTPUT=$(echo '{"tool_input":{"command":"yarn add express"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "yarn add → deny" '"permissionDecision":"deny"' "$OUTPUT"

# npm ci → modern deny
OUTPUT=$(echo '{"tool_input":{"command":"npm ci"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "npm ci → deny" '"permissionDecision":"deny"' "$OUTPUT"

# pnpm install → silent allow (no output = implicit allow)
OUTPUT=$(echo '{"tool_input":{"command":"pnpm install"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "pnpm install → exit 0" 0 $?
assert_not_contains "pnpm install → no deny" '"deny"' "$OUTPUT"

# npm run test → NOT denied (only package management is denied)
OUTPUT=$(echo '{"tool_input":{"command":"npm run test"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "npm run → no deny" '"deny"' "$OUTPUT"

# BUG TEST: npm update → should deny
OUTPUT=$(echo '{"tool_input":{"command":"npm update lodash"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "npm update → deny" '"permissionDecision":"deny"' "$OUTPUT"

# BUG TEST: npm remove → should deny
OUTPUT=$(echo '{"tool_input":{"command":"npm remove lodash"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "npm remove → deny" '"permissionDecision":"deny"' "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 16/22: scope-drift.sh (manual/utility) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/scope-drift.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

# No plan file → outputs no_plan status
OUTPUT=$(bash "$HOOK" 2>/dev/null)
assert_exit "no plan → exit 0" 0 $?
# May output no_plan or empty depending on .claude/plans/
assert_valid_json "no plan → valid JSON or multi-line" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 17/22: security-audit-precommit.sh (PreToolUse[Bash]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/security-audit-precommit.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "not json"

# Non-commit command → exit 0 (no trigger)
OUTPUT=$(echo '{"tool_input":{"command":"ls -la"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-commit → exit 0" 0 $?

# git commit command → runs pnpm audit (may block or allow depending on vulns)
OUTPUT=$(echo '{"tool_input":{"command":"git commit -m \"test\""}}' | bash "$HOOK" 2>/dev/null)
# Should exit 0 regardless (either allow or block in JSON)
assert_exit "git commit → exit 0" 0 $?
assert_valid_json "git commit audit → valid JSON" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 18/22: security-gate.sh (PreToolUse[Write|Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/security-gate.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""
assert_no_crash "malformed JSON no crash" "$HOOK" "garbage"

# Non Write/Edit → silent allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "non Write/Edit → no deny" '"deny"' "$OUTPUT"

# Clean content → silent allow
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"content":"const x = 42;"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "clean content → no deny" '"deny"' "$OUTPUT"

# Content with private key → warning
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"new_string":"const key = \"0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef\""}}' | bash "$HOOK" 2>/dev/null)
assert_contains "private key → warning" "SECURITY WARNING" "$OUTPUT"
assert_not_contains "private key → still allows (warn not deny)" '"deny"' "$OUTPUT"

# Content with innerHTML → warning
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"content":"element.innerHTML = userInput"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "innerHTML → warning" "SECURITY WARNING" "$OUTPUT"

# Content with hardcoded API key
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"content":"ANTHROPIC_API_KEY = \"sk-ant-abcdefghijklmnop12345\""}}' | bash "$HOOK" 2>/dev/null)
assert_contains "hardcoded API key → warning" "SECURITY WARNING" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 19/22: session-start-context.sh (SessionStart) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/session-start-context.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

# Should produce systemMessage with branch info
OUTPUT=$(bash "$HOOK" 2>/dev/null)
assert_exit "exits 0" 0 $?
assert_contains "has systemMessage" "systemMessage" "$OUTPUT"
assert_contains "has Branch info" "Branch" "$OUTPUT"
assert_valid_json "valid JSON output" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 20/22: shared-types-change.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/shared-types-change.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# No file_path → exit 0
OUTPUT=$(echo '{}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file_path → exit 0" 0 $?

# Non-shared file → exit 0 (hook runs grep but will find importers anyway)
OUTPUT=$(echo '{"tool_input":{"file_path":"/path/to/apps/web/file.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-shared file → exit 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 21/22: skill-sync-reminder.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/skill-sync-reminder.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# Non-skill file → no reminder
OUTPUT=$(echo '{"tool_input":{"file_path":"/path/to/file.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-skill → exit 0" 0 $?
assert_not_contains "non-skill → no reminder" "skill-sync" "$OUTPUT"

# Skill file → reminder
OUTPUT=$(echo '{"tool_input":{"file_path":"/project/.claude/skills/test/SKILL.md"}}' | bash "$HOOK" 2>/dev/null)
assert_contains "skill file → skill-sync reminder" "skill-sync" "$OUTPUT"
assert_valid_json "skill reminder → valid JSON" "$OUTPUT"

# Non-SKILL.md in skills dir → no reminder
OUTPUT=$(echo '{"tool_input":{"file_path":"/project/.claude/skills/test/helper.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_not_contains "non-SKILL.md → no reminder" "skill-sync" "$OUTPUT"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 22/22: solhint-on-sol-edit.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/solhint-on-sol-edit.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# Non .sol file → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"/path/to/file.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-sol → exit 0" 0 $?

# Non-existent .sol file → exit 0
OUTPUT=$(echo '{"tool_input":{"file_path":"/project/contracts/nonexistent.sol"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-existent sol → exit 0" 0 $?

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 22b: solidity-compile-check.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/solidity-compile-check.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

# This hook doesn't read stdin — it just compiles
# It will try to cd to contracts/ and compile — may fail in test env but shouldn't crash
assert_no_crash "no crash even without stdin" "$HOOK" ""

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "=== Hook 22c: typecheck-on-save.sh (PostToolUse[Edit]) ==="
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
HOOK="$HOOKS_DIR/typecheck-on-save.sh"

test -f "$HOOK" && test -x "$HOOK"
assert_exit "exists and is executable" 0 $?

assert_no_crash "empty input no crash" "$HOOK" ""

# Non Write/Edit → exit 0
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non Write/Edit → exit 0" 0 $?

# Non-TS file → exit 0
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.py"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "non-TS → exit 0" 0 $?

# .d.ts → skip
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/types.d.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit ".d.ts → skip" 0 $?

# .test.ts → skip
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/to/file.test.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit ".test.ts → skip" 0 $?

# node_modules → skip
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/path/node_modules/pkg/index.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_exit "node_modules → skip" 0 $?

# No file path → exit 0
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{}}' | bash "$HOOK" 2>/dev/null)
assert_exit "no file → exit 0" 0 $?


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Summary
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "HOOK AUDIT RESULTS"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Passed: $PASS"
echo "  Failed: $FAIL"
echo "  Skipped: $SKIP"
TOTAL=$((PASS + FAIL + SKIP))
echo "  Total:  $TOTAL"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ "$FAIL" -gt 0 ]; then
  exit 1
else
  exit 0
fi
