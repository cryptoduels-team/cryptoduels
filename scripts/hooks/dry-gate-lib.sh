#!/usr/bin/env bash
# DRY new-clones gate — sourceable library (installed by simple-git-hooks).
#
# Exposes dry_new_clones_gate <gate-cmd>: runs the command and decides from
# its output (never from the exit code alone — jscpd exits 1 BOTH when the
# gate fires AND on an unreadable config, official docs/rust.md#exit-codes):
#
#   - any "Clone found ... [NEW]" line  -> BLOCK (new clones vs baseline)
#   - gate exit 0                       -> PASS (clone lines without [NEW]
#     are tolerated baseline debt — the normal state of this repo)
#   - exit != 0 WITH "Clone found" lines -> BLOCK (ambiguous: clones reported
#     on a failed run without markers — fail closed; inspect the output)
#   - exit != 0 without clone lines     -> WARN + continue (tool/config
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

  # Tolerated debt: clone lines without [NEW] + exit 0 = every clone is in
  # the baseline (the ~110 legacy clones). Normal state of this repo — pass.
  if [ "$gate_exit" -eq 0 ]; then
    echo "DRY gate passed: no new clones."
    return 0
  fi

  if printf '%s\n' "$gate_output" | grep -q 'Clone found ('; then
    # Failed run WITH clone lines but no [NEW] markers: either the marker
    # format changed upstream or output truncated while new clones exist.
    # Ambiguity on a FAILED run resolves fail-closed.
    printf '%s\n' "$gate_output"
    echo "DRY gate blocked: failed run reported clones without [NEW] markers — ambiguous output, fail-closed." >&2
    echo "Check jscpd output format against the pinned version (jscpd 5.4.0) before overriding." >&2
    return 1
  fi

  printf '%s\n' "$gate_output" >&2
  echo "WARNING: DRY gate tool failed (exit $gate_exit) — skipped; not treated as a finding." >&2
  return 0
}
