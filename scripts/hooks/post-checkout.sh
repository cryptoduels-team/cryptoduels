#!/usr/bin/env bash
# CryptoDuels post-checkout hook — keep dependencies in sync when a checkout
# changes package.json or pnpm-lock.yaml.
#
# Installed by simple-git-hooks (package.json → simple-git-hooks.post-checkout).
#
# First-party file. post-checkout must NEVER fail (git requirement).

set -euo pipefail

# === PATH bootstrap ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"

# post-checkout receives: <previous-sha> <new-sha> <flag>
# flag is 1 for a branch checkout, 0 for a file checkout.
PREV_SHA="${1:-}"
NEW_SHA="${2:-}"
FLAG="${3:-}"

# Only act on branch checkouts (flag=1). File checkouts must never trigger.
if [ "$FLAG" != "1" ]; then
  exit 0
fi

# Guard: pnpm must be available.
if ! command -v pnpm >/dev/null 2>&1; then
  echo "post-checkout: pnpm not found in PATH — skipping dependency check." >&2
  exit 0
fi

# Guard: an all-zeros previous SHA means a first checkout or new branch
# created by `git checkout -b`; no prior tree exists to diff against
# (finding 17).  Both-SHA-zeros also means a fresh clone where
# node_modules is already in sync (finding 18) — skip the install.
if [ "$PREV_SHA" = "0000000000000000000000000000000000000000" ] || \
   [ "$NEW_SHA"  = "0000000000000000000000000000000000000000" ]; then
  exit 0
fi

# Detect whether the two SHAs changed dependency files.
CHANGED_FILES=$(git diff --name-only "$PREV_SHA" "$NEW_SHA" -- pnpm-lock.yaml package.json 2>/dev/null || true)

if [ -z "$CHANGED_FILES" ]; then
  exit 0
fi

echo "post-checkout: dependency file(s) changed — running pnpm install..."
pnpm install || echo "WARNING: pnpm install failed. Review lockfile for issues." >&2

# post-checkout MUST exit 0 — a non-zero exit aborts the checkout.
exit 0
