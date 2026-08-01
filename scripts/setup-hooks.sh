#!/usr/bin/env bash
# Setup git hooks for CryptoDuels security automation
# Run this after cloning: bash scripts/setup-hooks.sh

HOOKS_DIR="$(git rev-parse --git-dir)/hooks"

# Pre-commit chain: skip/todo policy → storage drift gate → Solhint → GGA
cat > "$HOOKS_DIR/pre-commit" << 'HOOK'
#!/usr/bin/env bash

# === .only / .skip / .todo policy enforce (F3-G2 / F3-G2b) ===
# Verifies AGENTS.md `.only/.skip/.todo policy` taxonomy on staged test files.
# Detects: .only (always BLOCKER), it.todo without // TODO-SPEC: marker,
# test.skip(true,...) without // BLOCKED-BY: marker, standalone describe.skip.
node scripts/check-skip-todo-markers.mjs
if [ $? -ne 0 ]; then
  echo "Skip/todo policy violations. Fix before committing (see AGENTS.md)."
  exit 1
fi

# === Storage layout drift gate (F3-G6) ===
# If the commit bumps an @openzeppelin/* dep (package.json or pnpm-lock.yaml),
# run `pnpm --filter contracts storage:check` to catch AST drift before the
# baseline goes stale. Engram #1113 documented the pattern; PR #333 was the
# manual hotfix. This gate moves the catch to pre-commit.
node scripts/check-storage-on-dep-bump.mjs
if [ $? -ne 0 ]; then
  echo "Storage drift gate blocked the commit. Resolve as instructed above."
  exit 1
fi

# === Solhint: check staged .sol files ===
SOL_FILES=$(git diff --cached --name-only --diff-filter=ACM -- '*.sol')
if [ -n "$SOL_FILES" ]; then
  echo "Solhint: checking staged .sol files..."
  # `git diff` emits repo-root-relative paths (e.g. `contracts/contracts/X.sol`)
  # but solhint runs from `contracts/` to pick up `.solhint.json`. Strip the
  # leading `contracts/` so the path resolves under solhint's cwd.
  RELATIVE_FILES=$(echo "$SOL_FILES" | awk '{ sub(/^contracts\//, ""); print }')
  ( cd contracts && echo "$RELATIVE_FILES" | xargs npx solhint )
  if [ $? -ne 0 ]; then
    echo "Solhint found issues. Fix before committing."
    exit 1
  fi
  echo "Solhint passed."
fi

# ======== GGA START ========
# Gentleman Guardian Angel - Code Review
gga run || exit 1
# ======== GGA END ========
HOOK

# Pre-push chain: F3-G7 file-size gate (FAIL-HARD) + Semgrep security scan
cat > "$HOOKS_DIR/pre-push" << 'HOOK'
#!/usr/bin/env bash

# Capture git's pre-push stdin once: bash's stdin is consumed by the first
# reader and the file-size gate needs the same protocol that the rest of the
# hook would otherwise eat.
STDIN_BUF=$(cat)

# === F3-G7 file-size gate (fail-hard) ===
# Convention: AGENTS.md "Maximo 400 lineas por archivo".
# Differential mode — blocks only when this push moves a file across the
# 400 LoC threshold; pre-existing violators (e.g. message.ts, CryptoDuelsVault.sol)
# stay silent because baseline is compared against the remote default head.
printf '%s' "$STDIN_BUF" | node scripts/check-file-size.mjs || {
  echo "F3-G7 file-size gate blocked the push. Split files above 400 LoC."
  exit 1
}

# === Semgrep security scan ===
echo "Running Semgrep security scan..."
export PYTHONUTF8=1

if ! command -v semgrep &>/dev/null; then
  echo "WARNING: semgrep not installed — skipping security scan."
  echo "Install: pip install semgrep"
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
  echo "WARNING: Semgrep crashed (exit $EXIT_CODE). Skipping."
  exit 0
fi

echo "Semgrep: no security issues found."
HOOK

chmod +x "$HOOKS_DIR/pre-commit" "$HOOKS_DIR/pre-push"
echo "Git hooks installed: pre-commit (skip-policy + storage-drift + Solhint + GGA) + pre-push (file-size + Semgrep)"
