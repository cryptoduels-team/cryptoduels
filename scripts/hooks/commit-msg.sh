#!/usr/bin/env bash
# CryptoDuels commit-msg hook — commitlint validation.
#
# Installed by simple-git-hooks (package.json → simple-git-hooks.commit-msg).
#
# First-party file.

set -euo pipefail

# === PATH bootstrap (Windows registry fallback) ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"

# If node is unavailable, skip linting (soft pass).
if ! command -v node &>/dev/null; then
  echo "WARNING: node not found on PATH — skipping commitlint." >&2
  exit 0
fi

# If commitlint is not installed, warn and pass through.
if ! npx --no-install commitlint --help &>/dev/null; then
  echo "WARNING: commitlint not installed. Install it to enforce conventional commits." >&2
  echo "Install: pnpm add -D @commitlint/cli @commitlint/config-conventional" >&2
  exit 0
fi

# Resolve the message file: git passes it as $1, but the simple-git-hooks wrapper
# appends the command without forwarding arguments, so fall back to the file git
# itself writes the message to.
MESSAGE_FILE="${1:-}"
if [ -z "$MESSAGE_FILE" ]; then
  MESSAGE_FILE=$(git rev-parse --git-path COMMIT_EDITMSG)
fi

# Run commitlint on the commit message file.
if ! npx --no-install commitlint --edit "$MESSAGE_FILE"; then
  echo "ERROR: commitlint validation failed." >&2
  echo "" >&2
  echo "Example: feat(lobby): add player matchmaking queue" >&2
  echo "Types: feat fix chore docs style refactor perf test build ci revert" >&2
  echo "Scopes: contracts vault resolver worker ws frontend lobby games wallet shared deploy" >&2
  exit 1
fi
