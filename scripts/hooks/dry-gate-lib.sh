#!/usr/bin/env bash
# DRY new-clones gate — sourceable library (installed by simple-git-hooks).
#
# Exposes dry_new_clones_gate <gate-cmd>: runs the command and decides from
# its output (never from the exit code alone — jscpd exits 1 BOTH when the
# gate fires AND on an unreadable config, official docs/rust.md#exit-codes):
#
#   - any "Clone found ... [NEW]" line  -> BLOCK (new clones vs baseline)
#   - "Clone found" lines WITHOUT [NEW] -> BLOCK (ambiguous: clones reported
#     but markers missing — fail closed; inspect `pnpm test:dry:gate` output)
#   - exit 0                            -> PASS
#   - anything else                     -> WARN + continue (tool/config
#     failure is not a finding; matches this hook's Semgrep fail-open rule)
#
# Blocking requires the caller to handle the return code: returns 1 on block,
# 0 otherwise. Output of a blocked/failed gate is re-printed for triage.

dry_new_clones_gate() {
  local gate_cmd="$1"
  local gate_exit=0 gate_output
  # eval is required so compound commands (semicolons, redirections) execute;
  # the input is repo-controlled (package.json script names), never user data.
  gate_output=$(eval "$gate_cmd" 2>&1) || gate_exit=$?

  # Note: the ( is a literal in ERE here (group left unclosed on purpose —
  # .* consumes the engine-type closing paren before [NEW]). Adding a ) would
  # change the match.
  if printf '%s\n' "$gate_output" | grep -q 'Clone found (.*\[NEW\]'; then
    printf '%s\n' "$gate_output"
    echo "DRY gate blocked: new code clones vs origin/main." >&2
    echo "Remediation: extract the duplicated block into a shared module, or add a jscpd:ignore-start/end wrapper around an accepted exception." >&2
    return 1
  fi

  if printf '%s\n' "$gate_output" | grep -q 'Clone found ('; then
    # Clones were reported but no line carries the [NEW] marker: either the
    # marker format changed upstream or the output is truncated. Ambiguity
    # resolves fail-closed — inspect the full output before pushing.
    printf '%s\n' "$gate_output"
    echo "DRY gate blocked: clones reported without [NEW] markers — ambiguous output, fail-closed." >&2
    echo "Check jscpd output format against the pinned version (jscpd 5.4.0) before overriding." >&2
    return 1
  fi

  if [ "$gate_exit" -eq 0 ]; then
    echo "DRY gate passed: no new clones."
    return 0
  fi

  printf '%s\n' "$gate_output" >&2
  echo "WARNING: DRY gate tool failed (exit $gate_exit) — skipped; not treated as a finding." >&2
  return 0
}
