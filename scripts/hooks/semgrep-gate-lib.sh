#!/usr/bin/env bash
# Semgrep gate — sourceable library (installed by simple-git-hooks).
#
# Exposes three pieces so pre-push.sh keeps only the wiring:
#
#   semgrep_prepare <stdin_buf> <list_file>
#     Reads the push's ref lines and writes the changed .ts/.tsx/.sol paths
#     to <list_file>. Sets SEMGREP_FILE_COUNT and SEMGREP_WHOLE_TREE (1 when
#     the change is too large for a per-file scan to stay cheap).
#
#   semgrep_scan_body <out_file> <rc_file> <list_file> <whole_tree>
#     Runs the scan. Writes the JSON report and the exit code to files,
#     because a gate_batch member is a subshell and cannot set a parent
#     variable. Always exits 0 so a finding does not fail the batch itself.
#
#   semgrep_decide <out_file> <rc_file>
#     Records pass / find / crash-skip in the ledger and sets SEMGREP_BLOCK.
#     Called by pre-push.sh AFTER TruffleHog, so the secret scan always runs
#     even when Semgrep found something.
#
# Why `--json --error` and not just `--error`: measured 2026-11-06 with
# semgrep 1.177.0, a TEXT-mode scan that finds something exits 2, and
# `--error` alone still exits 2. This hook reads exit 1 as "findings" and
# anything else as "crashed, skip", so before this the gate could not block
# at all — two ERROR findings sat in the tree unblocked. Only `--json
# --error` returns 1 for findings and 0 for clean.
#
# Why `--severity ERROR`: this tree carries 107 INFO findings. A gate that
# fires on noise gets bypassed, and a bypassed gate measures nothing.
#
# Why the changed files and not the whole tree: the whole-tree scan cost
# 12.6 s on every push and, measured 2026-11-05, exited 0 — it re-confirmed
# a state already known to be clean. A handful of changed files costs 3-4 s.
#
# Full-tree coverage does not disappear with this: the Semgrep Cloud Platform
# GitHub App runs a whole-repository scan on every pull request (evidenced by
# the `semgrep-cloud-platform/scan` check and by the `.semgrepignore` at the
# repo root, which excludes `.pi/`, `docs/` and `coverage/`). This local gate
# is the fast feedback loop on the diff; the cloud scan is the backstop. The
# correction is recorded here because an earlier version of this comment said
# nothing else ran Semgrep, and that was wrong.

SEMGREP_CONFIG_ARGS='--config p/security-audit --config p/smart-contracts'
SEMGREP_MAX_FILES=200

semgrep_prepare() {
  local stdin_buf="$1"
  local list_file="$2"
  # Raw concatenation of every ref's diff. Written to a file rather than piped
  # so the loop below stays in this shell: a `while` on the left of a pipe runs
  # in a subshell, and SEMGREP_DIFF_FAILED would never reach the caller.
  local raw
  raw=$(mktemp)

  SEMGREP_DIFF_FAILED=0
  if [ -n "$stdin_buf" ]; then
    while IFS=' ' read -r _sg_ref sg_pushed_sha _sg_target sg_target_sha; do
      [ -z "$sg_pushed_sha" ] && continue
      # All-zeros local sha = the push deletes a remote ref; nothing to scan.
      [ "$sg_pushed_sha" = "0000000000000000000000000000000000000000" ] && continue
      case "$sg_target_sha" in
        '' | 0000000000000000000000000000000000000000) local sg_base=origin/main ;;
        *) local sg_base=$sg_target_sha ;;
      esac
      # An empty file list and "could not compute the diff" are DIFFERENT facts.
      # Collapsing them into one empty value made this gate fail open: on a
      # shallow clone, or when pushing to a remote branch whose tip is not in
      # the local object database (`fatal: bad object`), the diff failed and the
      # hook reported "no changed source files" while scanning nothing.
      if ! git diff --name-only --diff-filter=ACMR "$sg_base" "$sg_pushed_sha" >>"$raw" 2>/dev/null; then
        SEMGREP_DIFF_FAILED=1
      fi
    done <<<"$stdin_buf"
  fi

  # A read error here would otherwise become an empty list, which the caller
  # reads as "nothing to scan" — the same fail-open shape this function was
  # fixed for, one level down. So an unreadable raw file scans everything.
  # Note grep's exit 1 means "no matching line", which is the legitimate
  # docs-only push, and must NOT be treated as a failure; only an unreadable
  # file is. The pipeline's status is sort's, so it is not inspected.
  if [ -r "$raw" ]; then
    grep -E '\.(ts|tsx|sol)$' "$raw" | sort -u >"$list_file" || true
  else
    SEMGREP_DIFF_FAILED=1
  fi
  rm -f "$raw"

  SEMGREP_FILE_COUNT=$(wc -l <"$list_file" | tr -d ' ')
  if [ "$SEMGREP_DIFF_FAILED" -eq 1 ]; then
    echo "Semgrep: could not compute the changed-file list for this push — scanning the whole tree instead." >&2
    : >"$list_file"
    SEMGREP_WHOLE_TREE=1
  elif [ "$SEMGREP_FILE_COUNT" -gt "$SEMGREP_MAX_FILES" ]; then
    echo "Semgrep: $SEMGREP_FILE_COUNT changed files — scanning the whole tree instead." >&2
    : >"$list_file"
    SEMGREP_WHOLE_TREE=1
  else
    SEMGREP_WHOLE_TREE=0
  fi
}

semgrep_scan_body() {
  local out_file="$1"
  local rc_file="$2"
  local list_file="$3"
  local whole_tree="$4"

  set --
  if [ "$whole_tree" -eq 0 ]; then
    while IFS= read -r f; do
      [ -n "$f" ] && [ -f "$f" ] && set -- "$@" "$f"
    done <"$list_file"
  fi

  if [ "$whole_tree" -eq 0 ] && [ $# -eq 0 ]; then
    echo '{}' >"$out_file"
    echo 0 >"$rc_file"
    exit 0
  fi

  if [ "$whole_tree" -eq 1 ]; then
    # shellcheck disable=SC2086 # config args are a fixed literal list
    semgrep scan $SEMGREP_CONFIG_ARGS \
      --include "*.ts" --include "*.tsx" --include "*.sol" \
      --exclude "node_modules" --exclude ".next" --exclude "dist" \
      --severity ERROR --error --json --quiet >"$out_file"
  else
    # shellcheck disable=SC2086 # config args are a fixed literal list
    semgrep scan $SEMGREP_CONFIG_ARGS \
      --severity ERROR --error --json --quiet "$@" >"$out_file"
  fi
  echo $? >"$rc_file"
}

semgrep_decide() {
  local out_file="$1"
  local rc_file="$2"

  SEMGREP_BLOCK=0
  # An EMPTY rc file means the scan never produced a verdict. Two different
  # reasons reach here, and they need different records:
  #
  #   - the caller skipped the gate before queuing it (no semgrep, no changed
  #     files): it already wrote its own `gate_skip`, so recording here would
  #     duplicate it.
  #   - the batch member was queued and died before writing its code: nothing
  #     was recorded, so a silent return would leave the ledger with no Semgrep
  #     row at all and no consumer could alert on the crash.
  #
  # SEMGREP_BATCH_ADDED tells the two apart. pre-push.sh pre-creates the file
  # with mktemp, so `-f` is always true and cannot be the test.
  #
  # This used to fall through to `rc=0` and record `pass`, telling the user
  # "no ERROR-severity findings" about a scan that never ran — the exact
  # fail-open this gate exists to prevent.
  if [ ! -s "$rc_file" ]; then
    if [ "${SEMGREP_BATCH_ADDED:-0}" = "1" ]; then
      echo "WARNING: Semgrep scan did not complete — no verdict for this push." >&2
      gate_skip semgrep "scan did not complete"
    fi
    rm -f "$out_file" "$rc_file"
    return 0
  fi

  local rc
  rc=$(cat "$rc_file")

  case "$rc" in
    0)
      gate_record semgrep pass
      echo "Semgrep: no ERROR-severity findings in the changed files."
      ;;
    1)
      gate_record semgrep find
      echo "Semgrep found ERROR-severity issues in the changed files:" >&2
      # The report is JSON; render path:line and rule so the finding is
      # actionable without opening the file.
      if command -v node >/dev/null 2>&1; then
        node -e '
          const fs = require("node:fs");
          let report;
          try { report = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); } catch { process.exit(0); }
          for (const r of report.results || []) {
            console.log(`  ${r.path}:${r.start.line}  ${r.check_id}`);
          }
        ' "$out_file" >&2 || true
      fi
      SEMGREP_BLOCK=1
      ;;
    *)
      echo "WARNING: Semgrep crashed (exit $rc). Skipping." >&2
      gate_skip semgrep "semgrep crashed"
      ;;
  esac

  rm -f "$out_file" "$rc_file"
}
