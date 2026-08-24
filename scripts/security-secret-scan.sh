#!/usr/bin/env bash
# Secret scanning with TruffleHog — CryptoDuels
# Run: bash scripts/security-secret-scan.sh
# Binary: trufflehog on PATH (or set TRUFFLEHOG_PATH)

set -euo pipefail

TRUFFLEHOG="${TRUFFLEHOG_PATH:-trufflehog}"

echo "=== TruffleHog Secret Scan ==="

# Check if trufflehog is available
if ! command -v "$TRUFFLEHOG" &>/dev/null; then
  echo "ERROR: trufflehog not found."
  echo ""
  echo "Install options:"
  echo "  Windows: download from https://github.com/trufflesecurity/trufflehog/releases"
  echo "  macOS:   brew install trufflehog"
  echo "  Go:      go install github.com/trufflesecurity/trufflehog/v3@latest"
  echo ""
  echo "Or set TRUFFLEHOG_PATH environment variable."
  exit 1
fi

echo "Using: $("$TRUFFLEHOG" --version 2>&1 | head -1)"
echo ""
echo "Scanning repo for verified secrets..."
echo ""

"$TRUFFLEHOG" git --no-update "file://$(pwd)" \
  --only-verified \
  --exclude-paths .trufflehogignore \
  --fail

echo ""
echo "Scan complete. No verified secrets found."
