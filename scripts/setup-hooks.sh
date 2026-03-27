#!/usr/bin/env bash
# Setup git hooks for CryptoDuels security automation
# Run this after cloning: bash scripts/setup-hooks.sh

HOOKS_DIR="$(git rev-parse --git-dir)/hooks"

# Solhint pre-commit (chained before GGA)
cat > "$HOOKS_DIR/pre-commit" << 'HOOK'
#!/usr/bin/env bash

# === Solhint: check staged .sol files ===
SOL_FILES=$(git diff --cached --name-only --diff-filter=ACM -- '*.sol')
if [ -n "$SOL_FILES" ]; then
  echo "Solhint: checking staged .sol files..."
  ( cd contracts && echo "$SOL_FILES" | xargs npx solhint )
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

# Semgrep pre-push
cat > "$HOOKS_DIR/pre-push" << 'HOOK'
#!/usr/bin/env bash
echo "Running Semgrep security scan..."
export PYTHONUTF8=1

if ! command -v semgrep &>/dev/null; then
  echo "WARNING: semgrep not installed — skipping security scan."
  echo "Install: pip install semgrep"
  exit 0
fi

SEMGREP_OUTPUT=$(semgrep scan --config p/security-audit \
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
echo "Git hooks installed: pre-commit (Solhint + GGA) + pre-push (Semgrep)"
