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
  echo "Running Solhint on staged .sol files..."
  cd contracts && npx solhint $SOL_FILES
  if [ $? -ne 0 ]; then
    echo "Solhint found issues. Fix them before committing."
    exit 1
  fi
  echo "Solhint passed."
  cd ..
fi

# ======== GGA START ========
# Gentleman Guardian Angel - Code Review
gga run || exit 1
# ======== GGA END ========
HOOK

# Semgrep pre-push
cat > "$HOOKS_DIR/pre-push" << 'HOOK'
#!/usr/bin/env bash
# Run Semgrep security scan before pushing
echo "Running Semgrep security scan..."
export PYTHONUTF8=1
semgrep scan --config p/security-audit --include "*.ts" --include "*.tsx" --include "*.sol" --exclude "node_modules" --exclude ".next" --exclude "dist" --quiet 2>/dev/null
if [ $? -ne 0 ]; then
  echo "Semgrep found security issues. Review before pushing."
  echo "Run: semgrep scan --config p/security-audit --include '*.ts' --include '*.tsx' --include '*.sol' --exclude 'node_modules' --text"
  exit 1
fi
echo "Semgrep: no security issues found."
HOOK

chmod +x "$HOOKS_DIR/pre-commit" "$HOOKS_DIR/pre-push"
echo "Git hooks installed: pre-commit (Solhint + GGA) + pre-push (Semgrep)"
