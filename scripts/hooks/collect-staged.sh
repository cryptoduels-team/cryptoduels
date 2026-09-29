#!/usr/bin/env bash
# collect-staged.sh — Sourceable helper for pre-commit hooks.
#
# Reads NUL-delimited file paths from stdin and copies each one into
# <destination-dir> while preserving its repository-relative directory
# structure.  Only regular files are copied (the caller typically filters
# with `[ -f "$f" ]` before invoking this helper, but we guard here too).
#
# Usage (inside a sourced hook script):
#   source scripts/hooks/collect-staged.sh
#   printf '%s\0' file1 file2 | collect_staged "$TMPDIR_TRUFFLE"

collect_staged() {
  local dest_dir="${1:?collect_staged requires a destination directory as \$1}"
  local f

  while IFS= read -r -d '' f; do
    # Strip leading ./  (git may emit them in some scenarios)
    f="${f#./}"

    # Only copy regular files
    [ -f "$f" ] || continue

    local dest_file
    dest_file="${dest_dir}/${f}"
    mkdir -p "$(dirname "$dest_file")"
    cp -- "$f" "$dest_file"
  done
}
