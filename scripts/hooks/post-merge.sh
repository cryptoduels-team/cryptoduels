#!/usr/bin/env bash
# CryptoDuels post-merge hook — auto-run pnpm install after dependency changes.
#
# Installed by simple-git-hooks (package.json → simple-git-hooks.post-merge).
#
# First-party file. Post-merge must NEVER fail (git requirement).

set -euo pipefail

# === PATH bootstrap ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"

# Detect whether a merge changed lockfile or package.json.
CHANGED_FILES=$(git diff-tree HEAD@{1} HEAD --name-only 2>/dev/null || true)

NEED_INSTALL=0
if echo "$CHANGED_FILES" | grep -qE 'pnpm-lock\.yaml|package\.json'; then
  NEED_INSTALL=1
fi

if [ "$NEED_INSTALL" = "1" ]; then
  echo "post-merge: dependency files changed — running pnpm install..."
  pnpm install || echo "WARNING: pnpm install failed. Review package-lock for issues." >&2
fi

# Post-merge MUST exit 0 — a non-zero exit aborts the merge.
exit 0
