#!/usr/bin/env bash
# CryptoDuels pre-push security chain (versioned, installed by simple-git-hooks).
#
# Chain: PATH bootstrap → F3-G7 file-size gate (fail-hard) → Semgrep security scan.
#
# First-party file. simple-git-hooks writes the wrapper; this is the gate body.
#
# ◾ THIRD-PARTY EXTENSION: do not append to .git/hooks/pre-push (regenerated
#   on install). Point your tool at the RC file instead
#   (`SIMPLE_GIT_HOOKS_RC=".git/hooks/pre-push.rc"`); the wrapper sources it
#   when present.

set -euo pipefail

# === PATH bootstrap (Windows registry fallback) ===
# shellcheck source=./path-bootstrap.sh
. "$(dirname "$0")/path-bootstrap.sh"

# Capture git's pre-push stdin once: bash's stdin is consumed by the first
# reader and the file-size gate needs the same protocol that the rest of the
# hook would otherwise eat.
STDIN_BUF=$(cat)

# === F3-G7 file-size gate (fail-hard) ===
# Convention: AGENTS.md "Maximo 400 lineas por archivo".
# Differential mode — blocks only when this push moves a file across the
# 400 LoC threshold; pre-existing violators (e.g. message.ts, CryptoDuelsVault.sol)
# stay silent because baseline is compared against the remote default head.
if ! printf '%s' "$STDIN_BUF" | node scripts/check-file-size.mjs; then
  echo "F3-G7 file-size gate blocked the push. Split files above 400 LoC."
  exit 1
fi

# === Semgrep security scan ===
echo "Running Semgrep security scan..."
export PYTHONUTF8=1

if ! command -v semgrep &>/dev/null; then
  echo "Semgrep NOT INSTALLED. Install it to enable the pre-push security scan." >&2
  echo "Install: pip install semgrep" >&2
  echo "Security gate skipped — this is a WARN, not a block." >&2
  exit 0
fi

SEMGREP_OUTPUT=$(semgrep scan \
  --config p/security-audit --config p/smart-contracts \
  --include "*.ts" --include "*.tsx" --include "*.sol" \
  --exclude "node_modules" --exclude ".next" --exclude "dist" \
  --quiet 2>&1)
EXIT_CODE=$?

if [ $EXIT_CODE -eq 1 ]; then
  echo "Semgrep found security issues:"
  echo "$SEMGREP_OUTPUT"
  exit 1
elif [ $EXIT_CODE -ne 0 ]; then
  echo "WARNING: Semgrep crashed (exit $EXIT_CODE). Skipping." >&2
  exit 0
fi

echo "Semgrep: no security issues found."

# === TruffleHog: repository-wide secret scan ===
if command -v trufflehog &>/dev/null; then
  echo "TruffleHog: scanning worktree files for verified secrets..."

  # Skip build outputs, caches and pack files: they hold no keys, and walking them
  # made this step read ~8 GB (4m33s) on every push — exactly the kind of friction
  # that pushes people to bypass the hooks. The patterns live in a versioned file
  # because regex backslashes do not survive shell interpolation reliably.
  TRUFFLE_EXCLUDES="$(dirname "$0")/trufflehog-excludes.txt"
  if [ ! -f "$TRUFFLE_EXCLUDES" ]; then
    echo "TruffleHog exclude list missing at $TRUFFLE_EXCLUDES — refusing to run the scan unexcluded." >&2
    exit 1
  fi

  # `--fail` is load-bearing, not decoration: trufflehog exits 0 while printing
  # verified_secrets: 2, so the `if ! trufflehog` gate below never fired on a
  # finding. Measured 2026-09-27 — exit 183 with --fail, 0 without it.
  if ! trufflehog filesystem --no-update --only-verified --fail -x "$TRUFFLE_EXCLUDES" "$(pwd)"; then
    echo "TruffleHog found verified secrets. Fix them before pushing." >&2
    exit 1
  fi
  echo "TruffleHog: no verified secrets found."
else
  echo "WARNING: trufflehog not installed. Install it to enable pre-push secret scanning." >&2
  echo "Install: brew install trufflehog | go install github.com/trufflesecurity/trufflehog/v3@latest" >&2
  exit 0
fi
