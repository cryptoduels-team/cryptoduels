#!/usr/bin/env bash
# Hook schema migration tests — TDD RED phase
# Validates that PreToolUse hooks emit schema-valid JSON per Claude Code official spec.
# Ref: https://code.claude.com/docs/en/hooks
#
# Bug being prevented: hooks emitting {"decision":"allow"} which is NOT a valid
# enum value (legacy `decision` accepts only "approve"|"block" for PreToolUse,
# both deprecated. Modern schema uses hookSpecificOutput.permissionDecision).
#
# These tests MUST FAIL against the current hooks (RED phase).
# After migration they all pass (GREEN).
#
# Run: bash .claude/hooks/__tests__/hooks-schema.test.sh

set -u

PASS=0
FAIL=0
HOOKS_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# ── helpers ────────────────────────────────────────────────────────────────

assert_no_invalid_decision_allow() {
  local name="$1" output="$2"
  # The exact bug: literal "decision":"allow" anywhere in output is schema-invalid.
  # Detect with tolerance for whitespace inside the JSON.
  if echo "$output" | grep -qE '"decision"[[:space:]]*:[[:space:]]*"allow"'; then
    echo "  FAIL: $name — emits invalid {\"decision\":\"allow\"}"
    echo "        output: $output"
    ((FAIL++))
  else
    echo "  PASS: $name"
    ((PASS++))
  fi
}

assert_valid_json_or_empty() {
  local name="$1" output="$2"
  if [ -z "$output" ]; then
    echo "  PASS: $name (empty stdout = implicit allow)"
    ((PASS++))
    return
  fi
  if echo "$output" | python3 -c "import sys,json; json.load(sys.stdin)" 2>/dev/null; then
    echo "  PASS: $name (valid JSON)"
    ((PASS++))
  else
    echo "  FAIL: $name (stdout is neither empty nor valid JSON)"
    echo "        output: $output"
    ((FAIL++))
  fi
}

assert_emits_deny() {
  local name="$1" output="$2"
  # Accept either modern schema (permissionDecision: "deny") or legacy
  # (decision: "block" — still valid, deprecated for PreToolUse).
  if echo "$output" | grep -qE '"permissionDecision"[[:space:]]*:[[:space:]]*"deny"'; then
    echo "  PASS: $name (modern deny)"
    ((PASS++))
  elif echo "$output" | grep -qE '"decision"[[:space:]]*:[[:space:]]*"block"'; then
    echo "  PASS: $name (legacy block)"
    ((PASS++))
  else
    echo "  FAIL: $name — neither modern deny nor legacy block emitted"
    echo "        output: $output"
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
    echo "        output: $haystack"
    ((FAIL++))
  fi
}

# ── 1. bash-pretool-guard.sh ────────────────────────────────────────────────
echo "=== bash-pretool-guard.sh (PreToolUse Bash) ==="
HOOK="$HOOKS_DIR/bash-pretool-guard.sh"

# Safe command (ls -la) — should allow without emitting invalid schema
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls -la"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "safe command does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "safe command stdout is parseable" "$OUTPUT"

# Non-Bash tool — should allow without emitting invalid schema
OUTPUT=$(echo '{"tool_name":"Read","tool_input":{"file_path":"/foo"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "non-bash tool does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "non-bash tool stdout parseable" "$OUTPUT"

# Empty command — should allow without emitting invalid schema
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":""}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "empty command does not emit invalid allow" "$OUTPUT"

# Destructive command (rm -rf /) — must deny
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf /"}}' | bash "$HOOK" 2>/dev/null)
assert_emits_deny "rm -rf / is denied" "$OUTPUT"
assert_no_invalid_decision_allow "deny path does not also emit invalid allow" "$OUTPUT"

# git commit — should pass through (no rules match), no invalid allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m \"test\""}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "git commit does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "git commit stdout parseable" "$OUTPUT"

# ── 2. file-guard.sh ────────────────────────────────────────────────────────
echo ""
echo "=== file-guard.sh (PreToolUse Read/Write/Edit) ==="
HOOK="$HOOKS_DIR/file-guard.sh"

# Non-file tool — should allow silently
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "non-file tool does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "non-file tool stdout parseable" "$OUTPUT"

# Read of safe file — should allow silently
OUTPUT=$(echo '{"tool_name":"Read","tool_input":{"file_path":"/tmp/safe.txt"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "safe Read does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "safe Read stdout parseable" "$OUTPUT"

# Write of safe file — should allow silently
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"/tmp/safe.txt"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "safe Write does not emit invalid allow" "$OUTPUT"

# Edit without file_path — should allow silently
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "Edit without file_path does not emit invalid allow" "$OUTPUT"

# ── 3. security-gate.sh ─────────────────────────────────────────────────────
echo ""
echo "=== security-gate.sh (PreToolUse Write/Edit) ==="
HOOK="$HOOKS_DIR/security-gate.sh"

# Non Write/Edit tool — should allow silently
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"ls"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "non-write tool does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "non-write tool stdout parseable" "$OUTPUT"

# Write of clean code — should allow silently
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"/foo.ts","content":"const x = 1;"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "clean code does not emit invalid allow" "$OUTPUT"

# Write of innerHTML (security warning) — must emit warning without invalid allow
OUTPUT=$(echo '{"tool_name":"Write","tool_input":{"file_path":"/foo.ts","content":"el.innerHTML = userInput;"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "innerHTML warning does not emit invalid allow" "$OUTPUT"
assert_contains "innerHTML warning emits systemMessage" "systemMessage" "$OUTPUT"
assert_valid_json_or_empty "innerHTML warning stdout parseable" "$OUTPUT"

# ── 4. security-audit-precommit.sh ──────────────────────────────────────────
echo ""
echo "=== security-audit-precommit.sh (PreToolUse Bash, git commit) ==="
HOOK="$HOOKS_DIR/security-audit-precommit.sh"

# git commit — runs audit; whatever it emits must not contain invalid allow
OUTPUT=$(echo '{"tool_name":"Bash","tool_input":{"command":"git commit -m \"test\""}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "audit hook does not emit invalid allow" "$OUTPUT"
assert_valid_json_or_empty "audit hook stdout parseable" "$OUTPUT"

# ── 5. enforce-skills-reminder.sh ───────────────────────────────────────────
echo ""
echo "=== enforce-skills-reminder.sh (PreToolUse Edit) ==="
HOOK="$HOOKS_DIR/enforce-skills-reminder.sh"

# Clean any session marker first to force the reminder branch
rm -f /tmp/claude-enforce-skills-* 2>/dev/null

# Edit a .ts file → reminder
OUTPUT=$(echo '{"tool_name":"Edit","tool_input":{"file_path":"/foo.ts"}}' | bash "$HOOK" 2>/dev/null)
assert_no_invalid_decision_allow "skills reminder does not emit invalid allow" "$OUTPUT"
assert_contains "skills reminder emits systemMessage" "systemMessage" "$OUTPUT"
assert_valid_json_or_empty "skills reminder stdout parseable" "$OUTPUT"

# Cleanup
rm -f /tmp/claude-enforce-skills-* 2>/dev/null

# ── 6. lib/emit.sh JSON escape edge cases ───────────────────────────────────
echo ""
echo "=== lib/emit.sh JSON escape correctness ==="

# shellcheck source=../lib/emit.sh
source "$HOOKS_DIR/lib/emit.sh"

# Letal case: multi-line input with a quote on line 2+
# (regression guard for a sed ordering bug where backslash/quote escape ran
#  per-cycle BEFORE the :a;N;$!ba slurp, leaving quotes on later lines literal)
OUT=$(hook_emit_warning $'line1\nline2 with "quote" here')
assert_valid_json_or_empty "multiline + quote on line 2 produces valid JSON" "$OUT"
assert_no_invalid_decision_allow "multiline + quote → no invalid allow" "$OUT"

# Multi-line with backslash AND quote mixed
OUT=$(hook_emit_deny $'first\nsecond \\path\\ "with quote"')
assert_valid_json_or_empty "multiline + backslash + quote produces valid JSON" "$OUT"
assert_emits_deny "multiline deny still emits deny shape" "$OUT"

# rewrite path with realistic multi-line bash command containing quotes
OUT=$(hook_emit_rewrite $'forge test\n  --match-test "test_X"')
assert_valid_json_or_empty "rewrite multi-line command produces valid JSON" "$OUT"
assert_contains "rewrite preserves command escape" "test_X" "$OUT"

# Tab + carriage return survive
OUT=$(hook_emit_warning $'col1\tcol2\rwith CR')
assert_valid_json_or_empty "tab + CR produces valid JSON" "$OUT"

# Empty string
OUT=$(hook_emit_warning "")
assert_valid_json_or_empty "empty string produces valid JSON" "$OUT"

# Backspace (0x08) — short JSON escape \b
OUT=$(hook_emit_warning $'a\bb')
assert_valid_json_or_empty "backspace produces valid JSON" "$OUT"
assert_contains "backspace becomes \\b" '\\b' "$OUT"

# Form feed (0x0C) — short JSON escape \f
OUT=$(hook_emit_warning $'a\fb')
assert_valid_json_or_empty "form feed produces valid JSON" "$OUT"
assert_contains "form feed becomes \\f" '\\f' "$OUT"

# Rare control char (0x01) — must use \u00XX form
OUT=$(hook_emit_warning $'pre\x01post')
assert_valid_json_or_empty "rare control char produces valid JSON" "$OUT"
assert_contains "rare control char becomes \\u0001" '\\u0001' "$OUT"

# Multiple rare control chars in one input (0x07 + 0x1F)
OUT=$(hook_emit_warning $'a\x07b\x1Fc')
assert_valid_json_or_empty "multiple rare control chars produce valid JSON" "$OUT"
assert_contains "0x07 becomes \\u0007" '\\u0007' "$OUT"
assert_contains "0x1F becomes \\u001F" '\\u001F' "$OUT"

# ── Summary ─────────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Results: $PASS passed, $FAIL failed"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

[ "$FAIL" -gt 0 ] && exit 1 || exit 0
