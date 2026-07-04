#!/usr/bin/env bash
# test-check-tsc-baseline.sh
#
# Smoke tests for check-tsc-baseline.sh and regenerate-tsc-baseline.sh that
# exercise their set-comparison logic WITHOUT invoking tsc. We do this by
# injecting a fake "pnpm" script on PATH that emits canned output, so we
# can assert on every branch (subset, equal, superset, zero-errors)
# deterministically.
#
# Run: bash apps/worker/scripts/test-check-tsc-baseline.sh
#
# Tests live in scripts/ rather than src/ so Vitest does not pick them up.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CHECK_SCRIPT="$SCRIPT_DIR/check-tsc-baseline.sh"
REGEN_SCRIPT="$SCRIPT_DIR/regenerate-tsc-baseline.sh"

if [ ! -x "$CHECK_SCRIPT" ]; then
  # Some filesystems (e.g. Windows / git worktrees) do not preserve the
  # executable bit. Run via bash explicitly in that case.
  RUN_CHECK=("bash" "$CHECK_SCRIPT")
else
  RUN_CHECK=("$CHECK_SCRIPT")
fi

if [ ! -x "$REGEN_SCRIPT" ]; then
  RUN_REGEN=("bash" "$REGEN_SCRIPT")
else
  RUN_REGEN=("$REGEN_SCRIPT")
fi

PASS=0
FAIL=0

# --- Helpers -------------------------------------------------------------------
make_fixture_workspace() {
  # Builds a fake workspace at $1 with .tsc-baseline.txt set to $2 (multiline
  # string of error lines, no header) and a fake `pnpm` shim that produces
  # tsc output equal to $3.
  local dir="$1"
  local baseline_lines="$2"
  local current_lines="$3"

  mkdir -p "$dir/bin"

  {
    echo "# tsc --noEmit baseline (test fixture)"
    printf '%s\n' "$baseline_lines"
  } > "$dir/.tsc-baseline.txt"

  # Fake `pnpm` that intercepts `pnpm exec tsc --noEmit` and prints the
  # canned current_lines. Anything else is forwarded to the real pnpm.
  cat > "$dir/bin/pnpm" <<'EOF'
#!/usr/bin/env bash
set -e
if [ "${1:-}" = "exec" ] && [ "${2:-}" = "tsc" ] && [ "${3:-}" = "--noEmit" ]; then
  printf '%s\n' "${TSC_FAKE_OUTPUT:-}"
  # Mimic tsc: exit 1 if there is any output, else 0.
  if [ -n "${TSC_FAKE_OUTPUT:-}" ]; then
    exit 1
  fi
  exit 0
fi
exec /usr/bin/env pnpm "$@"
EOF
  chmod +x "$dir/bin/pnpm" 2>/dev/null || true

  # Stash the canned output for the shim to read.
  printf '%s\n' "$current_lines" > "$dir/.fake-tsc-output"
}

run_test() {
  local name="$1"
  local workspace="$2"
  local expected_exit="$3"
  local expected_substring="$4"

  echo "----------------------------------------------------------------------"
  echo "TEST: $name"

  local fake_output
  fake_output="$(cat "$workspace/.fake-tsc-output")"

  set +e
  PATH="$workspace/bin:$PATH" TSC_FAKE_OUTPUT="$fake_output" \
    "${RUN_CHECK[@]}" "$workspace" > "$workspace/.test-stdout" 2>&1
  local actual_exit=$?
  set -e

  local pass=1
  if [ "$actual_exit" -ne "$expected_exit" ]; then
    echo "  FAIL: expected exit $expected_exit, got $actual_exit"
    pass=0
  fi
  if [ -n "$expected_substring" ]; then
    if ! grep -qF "$expected_substring" "$workspace/.test-stdout"; then
      echo "  FAIL: expected substring not found: $expected_substring"
      pass=0
    fi
  fi

  if [ "$pass" -eq 1 ]; then
    echo "  PASS"
    PASS=$((PASS + 1))
  else
    echo "  -- stdout/stderr below --"
    cat "$workspace/.test-stdout"
    echo "  -- end --"
    FAIL=$((FAIL + 1))
  fi
}

run_regen_test() {
  # Runs regenerate-tsc-baseline.sh against a fake workspace and asserts the
  # exit code, that .tsc-baseline.txt exists with the expected header, and
  # that the body has the expected number of error lines (non-comment).
  local name="$1"
  local workspace="$2"
  local expected_exit="$3"
  local expected_error_count="$4"

  echo "----------------------------------------------------------------------"
  echo "TEST: $name"

  local fake_output
  fake_output="$(cat "$workspace/.fake-tsc-output")"

  set +e
  PATH="$workspace/bin:$PATH" TSC_FAKE_OUTPUT="$fake_output" \
    "${RUN_REGEN[@]}" "$workspace" > "$workspace/.test-stdout" 2>&1
  local actual_exit=$?
  set -e

  local pass=1
  if [ "$actual_exit" -ne "$expected_exit" ]; then
    echo "  FAIL: expected exit $expected_exit, got $actual_exit"
    pass=0
  fi

  local baseline="$workspace/.tsc-baseline.txt"
  if [ ! -f "$baseline" ]; then
    echo "  FAIL: baseline file was not written: $baseline"
    pass=0
  else
    if ! grep -qE '^# tsc --noEmit baseline for ' "$baseline"; then
      echo "  FAIL: baseline header missing"
      pass=0
    fi
    local actual_count
    actual_count="$(grep -cvE '^(#|[[:space:]]*$)' "$baseline" || true)"
    if [ "$actual_count" -ne "$expected_error_count" ]; then
      echo "  FAIL: expected $expected_error_count error line(s) in baseline, got $actual_count"
      pass=0
    fi
  fi

  if [ "$pass" -eq 1 ]; then
    echo "  PASS"
    PASS=$((PASS + 1))
  else
    echo "  -- stdout/stderr below --"
    cat "$workspace/.test-stdout"
    echo "  -- baseline file below --"
    [ -f "$baseline" ] && cat "$baseline" || echo "(missing)"
    echo "  -- end --"
    FAIL=$((FAIL + 1))
  fi
}

# --- Test 1: identical baseline + current → exit 0 ----------------------------
WS1="$(mktemp -d)"
make_fixture_workspace "$WS1" \
  "src/a.ts(1,1): error TS1234: foo" \
  "src/a.ts(1,1): error TS1234: foo"
run_test "identical baseline and current → pass" "$WS1" 0 "type-check baseline gate passed"

# --- Test 2: current is subset (errors fixed) → exit 0 with friendly msg ------
WS2="$(mktemp -d)"
make_fixture_workspace "$WS2" \
  "$(printf 'src/a.ts(1,1): error TS1234: foo\nsrc/b.ts(2,2): error TS5678: bar')" \
  "src/a.ts(1,1): error TS1234: foo"
run_test "current ⊊ baseline (errors fixed) → pass + suggest update" "$WS2" 0 "pre-existing error(s) fixed since baseline"

# --- Test 3: current is superset (regression) → exit 1 with diff --------------
WS3="$(mktemp -d)"
make_fixture_workspace "$WS3" \
  "src/a.ts(1,1): error TS1234: foo" \
  "$(printf 'src/a.ts(1,1): error TS1234: foo\nsrc/c.ts(3,3): error TS9999: brand new error')"
run_test "current ⊋ baseline (regression) → fail + show diff" "$WS3" 1 "src/c.ts(3,3): error TS9999: brand new error"

# --- Test 4: regenerate baseline when tsc has 0 errors (zero-errors case) -----
# Regression guard for the POSIX `grep` exit-1-on-no-match gotcha. When a
# workspace becomes clean, the inner pipeline `printf | grep -E ... | sed |
# sort -u` returns 1 because the first grep finds nothing. Without `|| true`
# at the end of the pipeline, `set -o pipefail` aborts the entire script and
# the baseline is never written. We assert the script exits 0 and writes a
# header-only baseline.
WS4="$(mktemp -d)"
make_fixture_workspace "$WS4" \
  "" \
  ""
run_regen_test "regen with 0 tsc errors → exit 0, header-only baseline" "$WS4" 0 0

# --- Test 5: check-baseline against an empty current output -------------------
# Baseline has 5 errors, current has 0 → strict subset, exits 0 with the
# friendly "errors fixed" message. Same POSIX gotcha as Test 4 but on the
# check side (CURRENT pipeline must tolerate zero matches).
WS5="$(mktemp -d)"
make_fixture_workspace "$WS5" \
  "$(printf 'src/a.ts(1,1): error TS1: a\nsrc/b.ts(2,2): error TS2: b\nsrc/c.ts(3,3): error TS3: c\nsrc/d.ts(4,4): error TS4: d\nsrc/e.ts(5,5): error TS5: e')" \
  ""
run_test "current empty, baseline non-empty → pass + suggest update" "$WS5" 0 "pre-existing error(s) fixed since baseline"

# --- Cleanup -------------------------------------------------------------------
rm -rf "$WS1" "$WS2" "$WS3" "$WS4" "$WS5"

# --- Verdict ------------------------------------------------------------------
echo "----------------------------------------------------------------------"
echo "Results: $PASS passed, $FAIL failed"
if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
exit 0
