#!/usr/bin/env bash
# CryptoDuels pre-commit security chain (versioned, installed by simple-git-hooks).
#
# Chain: PATH bootstrap → .only/.skip/.todo policy → storage-drift gate →
# Solhint + Aderyn (staged .sol) → GGA review.
#
# First-party file. simple-git-hooks writes the wrapper (RC source + SKIP
# marker); this file is the full gate chain that runs inside it.

set -euo pipefail

# === PATH bootstrap (Windows registry fallback) ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"

# === .only / .skip / .todo policy enforce (F3-G2 / F3-G2b) ===
# Verifies AGENTS.md `.only/.skip/.todo policy` taxonomy on staged test files.
# Detects: .only (always BLOCKER), it.todo without // TODO-SPEC: marker,
# test.skip(true,...) without // BLOCKED-BY: marker, standalone describe.skip.
if ! node scripts/check-skip-todo-markers.mjs; then
  echo "Skip/todo policy violations. Fix before committing (see AGENTS.md)."
  exit 1
fi

# === Storage layout drift gate (F3-G6) ===
# If the commit bumps an @openzeppelin/* dep, run the storage check to catch
# AST drift before the baseline goes stale.
if ! node scripts/check-storage-on-dep-bump.mjs; then
  echo "Storage drift gate blocked the commit. Resolve as instructed above."
  exit 1
fi

# === Solhint + Aderyn: staged .sol files ===
SOL_FILES=$(git diff --cached --name-only --diff-filter=ACM -- '*.sol')
if [ -n "$SOL_FILES" ]; then
  echo "Solhint: checking staged .sol files..."
  # git diff emits repo-root-relative paths; solhint runs from contracts/ to
  # pick up .solhint.json, so strip the leading contracts/ prefix.
  RELATIVE_FILES=$(echo "$SOL_FILES" | awk '{ sub(/^contracts\//, ""); print }')
  if ! (cd contracts && echo "$RELATIVE_FILES" | xargs -r npx solhint); then
    echo "Solhint found issues. Fix before committing."
    exit 1
  fi
  echo "Solhint passed."

  # Aderyn custom detectors: staged production contracts only.
  ADERYN_BIN="${ADERYN_BIN:-}"
  if [ -z "$ADERYN_BIN" ] && command -v aderyn >/dev/null 2>&1; then
    ADERYN_BIN="$(command -v aderyn)"
  fi
  if [ -n "$ADERYN_BIN" ] && [ -x "$ADERYN_BIN" ]; then
    echo "Aderyn custom: checking staged .sol files..."
    PROD_FILES=$(echo "$SOL_FILES" | grep -E '^contracts/contracts/[^/]+\.sol$' || true)
    if [ -n "$PROD_FILES" ]; then
      (
        cd contracts
        TOML_BAK=0
        if [ -f aderyn.toml ]; then
          mv aderyn.toml aderyn.toml.bak
          TOML_BAK=1
        fi
        ADERYN_OUTPUT=$("$ADERYN_BIN" . --src contracts -o /dev/stdout 2>&1)
        ADERYN_EXIT=$?
        if [ "$TOML_BAK" = "1" ]; then
          mv aderyn.toml.bak aderyn.toml
        fi
        if [ $ADERYN_EXIT -ne 0 ]; then
          echo "Aderyn crashed. Fix or run: cd contracts && pnpm security:aderyn:custom" >&2
          exit 1
        fi
        CUSTOM_HIGH=$(echo "$ADERYN_OUTPUT" | grep -E "cryptoduels-player-single-duel|cryptoduels-vrf-callback-safety" || true)
        if [ -n "$CUSTOM_HIGH" ]; then
          echo "Aderyn custom HIGH findings detected. Fix before committing." >&2
          echo "$CUSTOM_HIGH" >&2
          exit 1
        fi
        echo "Aderyn custom passed."
      ) || exit 1
    fi
  else
    echo "Aderyn binary not found at $ADERYN_BIN — skipping custom check."
  fi
fi

# ======== GGA START ========
# Gentleman Guardian Angel - Code Review
if ! gga run; then
  echo "GGA review blocked the commit. Fix findings before committing."
  exit 1
fi
# ======== GGA END ========