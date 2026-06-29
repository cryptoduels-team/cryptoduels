#!/usr/bin/env bash
# Secret scanning with TruffleHog — CryptoDuels
# Run: bash scripts/security-secret-scan.sh
# Install: go install github.com/trufflesecurity/trufflehog/v3@latest
#   or: brew install trufflehog (macOS)
#   or: download from https://github.com/trufflesecurity/trufflehog/releases

set -euo pipefail

echo "=== TruffleHog Secret Scan ==="

if ! command -v trufflehog &>/dev/null; then
  echo "ERROR: trufflehog not installed."
  echo ""
  echo "Install options:"
  echo "  macOS:   brew install trufflehog"
  echo "  Go:      go install github.com/trufflesecurity/trufflehog/v3@latest"
  echo "  Binary:  https://github.com/trufflesecurity/trufflehog/releases"
  echo ""
  echo "After install, run: trufflehog git file://$(pwd) --only-verified"
  exit 1
fi

echo "Scanning repo for verified secrets..."
echo ""

trufflehog git "file://$(pwd)" \
  --only-verified \
  --exclude-paths .trufflehogignore \
  --fail

echo ""
echo "Scan complete. No verified secrets found."
